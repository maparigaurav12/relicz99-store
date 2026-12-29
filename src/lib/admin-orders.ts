import { buildEnquiry } from '@/lib/enquiries';
import {
  assertWriteConfigured,
  fail,
  json,
  ORDER_CHANNELS,
  ORDER_STATUSES,
  refField,
  requireAdmin,
  round,
  text,
} from '@/lib/admin-common';
import {
  discountRejectReason,
  matchCoupon,
  orderTotals,
  priceOrderLines,
  type LineRequest,
} from '@/lib/admin-order-pricing';
import { fetchCoupons, normaliseCode } from '@/lib/coupons';
import { HttpError, readJSON } from '@/lib/http';
import {
  cleanTracking,
  safeLink,
  TRACKING_FIELDS,
  trackingOf,
  withoutTrackingLines,
  withTrackingLines,
  type OrderTracking,
} from '@/lib/order-extras';
import type { ExeqraDb } from '@/lib/exeqra-records';
import type { AuthUser } from '@/lib/auth';
import {
  campaignsView,
  fetchView,
  productsLinkView,
  resolveCouponEligibility,
} from '@/lib/matchday-refs';

async function loadCatalog(db: ExeqraDb) {
  const [products, variants] = await Promise.all([
    db.listAll('products'),
    db.listAll('variants'),
  ]);
  return {
    products: (products || []).map((r) => r.data),
    variants: (variants || []).map((r) => r.data),
  };
}

async function loadCoupons(
  db: ExeqraDb,
  env: NodeJS.ProcessEnv | Record<string, string | undefined>,
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  const fromDb = ((await db.listAll('coupons')) || []).map((r) => r.data);
  if (fromDb.length) return fromDb;
  try {
    return await fetchCoupons(env, fetchImpl);
  } catch {
    return [];
  }
}

async function withMatchdayCoupon(
  coupon: Record<string, unknown> | null,
  env: NodeJS.ProcessEnv | Record<string, string | undefined>,
  fetchImpl: typeof fetch,
) {
  if (!coupon || !/MATCHDAY/i.test(text(coupon.coupon_type))) return coupon;
  try {
    const [campaigns, mappings] = await Promise.all([
      fetchView(env, campaignsView(env), fetchImpl),
      fetchView(env, productsLinkView(env), fetchImpl),
    ]);
    const resolved = resolveCouponEligibility([coupon], campaigns, mappings);
    return (resolved?.[0] as Record<string, unknown>) || coupon;
  } catch {
    return coupon;
  }
}

function normaliseOrderRow(d: Record<string, unknown>) {
  const tracking = trackingOf(d);
  return {
    tracking_courier: tracking.courier || '',
    tracking_number: tracking.number || '',
    tracking_url: tracking.url || '',
    tracking_eta: tracking.eta || '',
    order_id: text(d.order_id),
    order_number: text(d.order_number),
    order_status: text(d.order_status) || 'ENQUIRY_SENT',
    channel: text(d.channel) || 'WHATSAPP_ENQUIRY',
    customer_name: text(d.customer_name),
    customer_phone: text(d.customer_phone),
    customer_email: text(d.customer_email),
    shipping_address: text(d.shipping_address),
    city: text(d.city),
    pincode: text(d.pincode),
    currency: text(d.currency) || 'INR',
    subtotal: Number(d.subtotal) || 0,
    discount_amount: Number(d.discount_amount) || 0,
    shipping_amount: Number(d.shipping_amount) || 0,
    total_amount: Number(d.total_amount) || 0,
    item_count: Number(d.item_count) || 0,
    coupon_id: refField(d.coupon_id, 'coupon_id'),
    coupon_code: text(d.coupon_code),
    creator_id: refField(d.creator_id, 'creator_id'),
    firebase_uid: text(d.firebase_uid) || undefined,
    user_id: text(d.user_id) || undefined,
    notes: withoutTrackingLines(d.notes),
    enquiry_sent_at: text(d.enquiry_sent_at),
    whatsapp_message: text(d.whatsapp_message),
    source_url: text(d.source_url),
  };
}

function orderDate(d: Record<string, unknown>) {
  return text(d.enquiry_sent_at) || text(d._createdAt) || text(d.createdAt);
}

async function itemsForOrder(db: ExeqraDb, orderId: string) {
  let rows = (await db.list('orderItems', { order_id: orderId })) || [];
  if (!rows.length) {
    rows =
      ((await db.listAll('orderItems')) || []).filter(
        (r) => refField(r.data.order_id, 'order_id') === orderId || text(r.data.order_id) === orderId,
      ) || [];
  }
  return rows.map((r) => ({ id: r.id, ...r.data }));
}

function bodyHas(body: Record<string, unknown>, key: string) {
  return Object.prototype.hasOwnProperty.call(body, key);
}

function lineExcluded(name: unknown) {
  return String(name || '').startsWith('(Removed)');
}

function applyStoredUnitPrices(
  items: Awaited<ReturnType<typeof priceOrderLines>>['items'],
  existingLines: Record<string, unknown>[],
) {
  const byId = new Map(existingLines.map((l) => [text(l.order_item_id), l]));
  for (const item of items) {
    if (!item.order_item_id || item.excluded) continue;
    const ex = byId.get(item.order_item_id);
    if (!ex) continue;
    const exPid = refField(ex.product_id, 'product_id') || text(ex.product_id);
    const sameProduct = exPid.toUpperCase() === item.product_id.toUpperCase();
    const sameSize = text(ex.size).toUpperCase() === text(item.size).toUpperCase();
    if (sameProduct && sameSize) {
      const stored = Number(ex.unit_price);
      if (Number.isFinite(stored) && stored >= 0) {
        item.unit_price = round(stored);
        item.line_total = round(item.unit_price * item.quantity);
      }
    }
  }
}

export function parseOrdersPath(pathname: string) {
  const base = '/api/admin/orders';
  const rest = pathname.replace(/\/+$/, '').slice(base.length);
  if (!rest || rest === '/') return { action: 'list' as const };
  const parts = rest.split('/').filter(Boolean);
  if (parts[0] === 'quote') return { action: 'quote' as const };
  if (parts[0] === 'catalog') return { action: 'catalog' as const };
  if (parts[0]) return { action: 'detail' as const, orderId: decodeURIComponent(parts[0]) };
  return { action: 'list' as const };
}

async function computeQuote(
  body: Record<string, unknown>,
  {
    db,
    env,
    fetchImpl,
    now,
  }: { db: ExeqraDb; env: NodeJS.ProcessEnv; fetchImpl: typeof fetch; now: number },
) {
  const catalog = await loadCatalog(db);
  const rawItems = Array.isArray(body.items) ? (body.items as LineRequest[]) : [];
  if (!rawItems.length) throw new HttpError(400, 'invalid', 'Send at least one item.', { items: 'Add items.' });
  const { items, errors } = priceOrderLines(rawItems, catalog.products, catalog.variants);
  if (Object.keys(errors).length) throw new HttpError(400, 'check_fields', 'Check the marked fields.', errors);

  const coupons = await loadCoupons(db, env, fetchImpl);
  let coupon = matchCoupon(
    coupons,
    text(body.coupon_id),
    text(body.coupon_code),
  );
  coupon = await withMatchdayCoupon(coupon, env, fetchImpl);
  const totals = orderTotals(items, coupon, now, body.shipping_amount);
  const reason = coupon && totals.discount_amount === 0
    ? discountRejectReason(coupon, totals.subtotal, now, items)
    : null;

  return { items, coupon: coupon ? { coupon_id: text(coupon.coupon_id), code: normaliseCode(coupon.code) } : null, ...totals, coupon_reject_reason: reason };
}

async function saveOrder(
  body: Record<string, unknown>,
  {
    db,
    env,
    fetchImpl,
    now,
    editing,
    orderId,
  }: {
    db: ExeqraDb;
    env: NodeJS.ProcessEnv;
    fetchImpl: typeof fetch;
    now: number;
    editing: boolean;
    orderId?: string;
  },
) {
  assertWriteConfigured(env);

  let existingData: Record<string, unknown> | null = null;
  let recordId: string | undefined;
  let existingLines: Record<string, unknown>[] = [];
  if (editing && orderId) {
    const existing = (await db.list('orders', { order_id: orderId })) || [];
    if (!existing[0]) throw new HttpError(404, 'not_found', 'Order not found.');
    existingData = existing[0].data;
    recordId = existing[0].id;
    existingLines = await itemsForOrder(db, orderId);
  }

  const catalog = await loadCatalog(db);
  const itemsInBody = bodyHas(body, 'items') && Array.isArray(body.items);
  let rawItems = itemsInBody ? (body.items as LineRequest[]) : [];
  if (editing && !itemsInBody) {
    rawItems = existingLines.map((i) => ({
      product_id: refField(i.product_id, 'product_id') || text(i.product_id),
      variant_id: text(i.variant_id),
      size: text(i.size),
      quantity: i.quantity,
      order_item_id: text(i.order_item_id),
      excluded: lineExcluded(i.product_name),
    }));
  }
  const { items, errors } = priceOrderLines(rawItems, catalog.products, catalog.variants);
  if (!items.length) throw new HttpError(400, 'invalid', 'Send at least one item.');
  if (Object.keys(errors).length) throw new HttpError(400, 'check_fields', 'Check the marked fields.', errors);
  if (editing && existingLines.length) applyStoredUnitPrices(items, existingLines);

  const coupons = await loadCoupons(db, env, fetchImpl);
  const hasCouponFields = bodyHas(body, 'coupon_code') || bodyHas(body, 'coupon_id');
  const couponCleared =
    hasCouponFields &&
    !text(body.coupon_id) &&
    !text(body.coupon_code);
  let coupon: Record<string, unknown> | null = null;
  if (editing && !hasCouponFields && existingData) {
    coupon = matchCoupon(
      coupons,
      refField(existingData.coupon_id, 'coupon_id'),
      text(existingData.coupon_code),
    );
  } else if (!couponCleared) {
    coupon = matchCoupon(coupons, text(body.coupon_id), text(body.coupon_code));
  }
  if (coupon) coupon = await withMatchdayCoupon(coupon, env, fetchImpl);
  if (!coupon && hasCouponFields && !couponCleared && (text(body.coupon_code) || text(body.coupon_id))) {
    throw new HttpError(400, 'invalid', 'That coupon code was not found.', { coupon_code: 'Unknown coupon.' });
  }

  let creator_id = '';
  if (bodyHas(body, 'creator_id')) creator_id = text(body.creator_id);
  else if (editing && existingData) creator_id = refField(existingData.creator_id, 'creator_id');
  if (!creator_id && coupon) creator_id = refField(coupon.creator_id, 'creator_id');
  if (creator_id) {
    const creators = (await db.list('creators', { creator_id })) || [];
    if (!creators.length) throw new HttpError(400, 'invalid', 'Unknown creator.', { creator_id: 'Not found.' });
  }

  const shippingInput = bodyHas(body, 'shipping_amount')
    ? body.shipping_amount
    : editing && existingData
      ? existingData.shipping_amount
      : body.shipping_amount;

  const totals = orderTotals(items, coupon, now, shippingInput);
  if (coupon && totals.discount_amount === 0) {
    const reason = discountRejectReason(coupon, totals.subtotal, now, items);
    if (reason) throw new HttpError(400, 'invalid', reason, { coupon_code: reason });
  }

  const statusRaw = bodyHas(body, 'order_status')
    ? text(body.order_status).toUpperCase()
    : editing
      ? text(existingData?.order_status).toUpperCase()
      : '';
  if (statusRaw && !ORDER_STATUSES.includes(statusRaw as (typeof ORDER_STATUSES)[number])) {
    throw new HttpError(400, 'invalid', 'Invalid order status.', { order_status: 'Pick a valid status.' });
  }

  const channelRaw = bodyHas(body, 'channel')
    ? text(body.channel).toUpperCase()
    : editing
      ? text(existingData?.channel).toUpperCase()
      : '';
  if (channelRaw && !ORDER_CHANNELS.includes(channelRaw as (typeof ORDER_CHANNELS)[number])) {
    throw new HttpError(400, 'invalid', 'Invalid channel.', { channel: 'Pick a valid channel.' });
  }

  const pickText = (key: string, fallback = '') =>
    bodyHas(body, key) ? text(body[key]) : text(existingData?.[key]) || fallback;

  const firebase_uid = bodyHas(body, 'firebase_uid') ? text(body.firebase_uid) : text(existingData?.firebase_uid);
  const user_id = firebase_uid ? firebase_uid : bodyHas(body, 'user_id') ? text(body.user_id) : text(existingData?.user_id) || undefined;

  const built = buildEnquiry(
    {
      order_id: editing ? orderId : body.order_id,
      order_number: editing ? undefined : body.order_number,
      items: items.map((i) => ({
        order_item_id: i.order_item_id,
        product_id: i.product_id,
        variant_id: i.variant_id,
        product_name: i.excluded ? '(Removed) ' + i.product_name : i.product_name,
        sku: i.sku,
        size: i.size,
        color: i.color,
        quantity: i.quantity,
        unit_price: i.excluded ? 0 : i.unit_price,
      })),
      shipping_amount: totals.shipping_amount,
      customer_name: pickText('customer_name'),
      customer_phone: pickText('customer_phone'),
      customer_email: pickText('customer_email'),
      shipping_address: pickText('shipping_address'),
      city: pickText('city'),
      pincode: pickText('pincode'),
    },
    new Date(now),
  );

  const orderData: Record<string, unknown> = {
    order_id: editing ? orderId : built.data.order_id,
    order_number: editing
      ? bodyHas(body, 'order_number')
        ? text(body.order_number) || undefined
        : text(existingData?.order_number) || undefined
      : built.data.order_number,
    order_status: statusRaw || (editing ? text(existingData?.order_status) : 'CONFIRMED'),
    channel: channelRaw || (editing ? text(existingData?.channel) : 'MANUAL'),
    customer_name: pickText('customer_name') || built.data.customer_name,
    customer_phone: pickText('customer_phone') || built.data.customer_phone,
    customer_email: pickText('customer_email') || built.data.customer_email,
    shipping_address: pickText('shipping_address'),
    city: pickText('city'),
    pincode: pickText('pincode'),
    currency: 'INR',
    subtotal: totals.subtotal,
    discount_amount: totals.discount_amount,
    shipping_amount: totals.shipping_amount,
    total_amount: totals.total_amount,
    item_count: totals.item_count,
    coupon_id: coupon ? text(coupon.coupon_id) : couponCleared || hasCouponFields ? '' : refField(existingData?.coupon_id, 'coupon_id'),
    coupon_code: coupon ? normaliseCode(coupon.code) : couponCleared || hasCouponFields ? '' : text(existingData?.coupon_code),
    creator_id: creator_id || '',
    notes: pickText('notes'),
    ...(!editing ? { enquiry_sent_at: new Date(now).toISOString() } : {}),
  };
  const trackingKeys = ['tracking_courier', 'tracking_number', 'tracking_url', 'tracking_eta'];
  const before = trackingOf(existingData || {});
  const tracking = trackingKeys.some((k) => bodyHas(body, k))
    ? {
        courier: text(body.tracking_courier),
        number: text(body.tracking_number),
        url: text(body.tracking_url),
        eta: text(body.tracking_eta),
      }
    : before;
  if (tracking.url && !safeLink(tracking.url)) {
    throw new HttpError(400, 'invalid', 'Enter a full tracking link starting with https://.', {
      tracking_url: 'Invalid link.',
    });
  }
  const clean = cleanTracking(tracking);
  const inNotes = { ...clean };
  for (const key of Object.keys(TRACKING_FIELDS) as (keyof OrderTracking)[]) {
    const field = TRACKING_FIELDS[key].find((f) => existingData && bodyHas(existingData, f));
    if (!field) continue;
    orderData[field] = clean[key] || null;
    delete inNotes[key];
  }
  orderData.notes = withTrackingLines(orderData.notes, inNotes);

  if (firebase_uid) {
    orderData.firebase_uid = firebase_uid;
    orderData.user_id = user_id || firebase_uid;
  } else if (bodyHas(body, 'firebase_uid')) {
    orderData.firebase_uid = '';
    orderData.user_id = '';
  }
  for (const k of Object.keys(orderData)) {
    if (orderData[k] === undefined) delete orderData[k];
  }
  if (!editing && !orderData.order_status) orderData.order_status = 'CONFIRMED';

  if (editing && recordId) {
    if (bodyHas(body, 'order_number') && text(body.order_number)) orderData.order_number = text(body.order_number);
    await db.merge('orders', recordId, orderData);
  } else {
    const created = await db.create('orders', orderData);
    recordId = created.id;
  }

  const oid = String(orderData.order_id);
  for (let i = 0; i < items.length; i++) {
    const line = items[i];
    const itemId =
      line.order_item_id ||
      oid + '-' + (i + 1) + (line.excluded ? '-x' : '');
    const itemData = {
      order_item_id: itemId,
      order_id: oid,
      product_id: line.product_id,
      variant_id: line.variant_id || '',
      product_name: line.excluded ? '(Removed) ' + line.product_name : line.product_name,
      sku: line.sku || '',
      size: line.size || '',
      color: line.color || '',
      quantity: line.quantity,
      unit_price: line.excluded ? 0 : line.unit_price,
      line_total: line.line_total,
    };
    const found = line.order_item_id
      ? (await db.list('orderItems', { order_item_id: line.order_item_id }))?.[0]
      : null;
    if (found) await db.merge('orderItems', found.id, itemData);
    else await db.create('orderItems', itemData);
  }

  const merged = (await db.list('orders', { order_id: oid }))?.[0];
  const lineRows = await itemsForOrder(db, oid);
  return { ok: true, order: { ...normaliseOrderRow(merged?.data || orderData), record_id: recordId }, items: lineRows };
}

export async function adminOrdersResponse(
  request: Request,
  {
    db,
    verify,
    env = process.env,
    fetch: fetchImpl = globalThis.fetch,
    now = Date.now,
    log = console.error,
  }: {
    db: ExeqraDb;
    verify: (t: string) => Promise<AuthUser>;
    env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
    fetch?: typeof fetch;
    now?: () => number;
    log?: (msg: string) => void;
  },
) {
  try {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
    const pathname = new URL(request.url).pathname.replace(/\/+$/, '');
    const parsed = parseOrdersPath(pathname);
    const { user } = await requireAdmin(request, { db, verify });
    const missing = !text(env?.EXEQRA_INGEST_TOKEN) ? ['EXEQRA_INGEST_TOKEN'] : [];
    const ts = now();

    if (parsed.action === 'catalog' && request.method === 'GET') {
      const catalog = await loadCatalog(db);
      const creators = ((await db.listAll('creators')) || []).map((r) => r.data);
      const coupons = await loadCoupons(db, env, fetchImpl);
      return json({
        user,
        products: catalog.products
          .filter((p) => p.is_active !== false)
          .map((p) => ({
            product_id: text(p.product_id),
            product_name: text(p.product_name),
            selling_price: Number(p.selling_price) || 0,
            sku: text(p.sku),
          })),
        variants: catalog.variants.map((v) => ({
          product_id: refField(v.product_id, 'product_id'),
          variant_id: text(v.variant_id),
          size: text(v.size),
          selling_price: Number(v.selling_price) || 0,
          available_quantity: Number(v.available_quantity) || 0,
        })),
        coupons: coupons.map((c) => ({
          coupon_id: text(c.coupon_id),
          code: normaliseCode(c.code),
          coupon_type: text(c.coupon_type),
          discount_type: text(c.discount_type),
          discount_value: Number(c.discount_value) || 0,
          is_active: c.is_active !== false,
          creator_id: refField(c.creator_id, 'creator_id'),
        })),
        creators: creators.map((c) => ({
          creator_id: text(c.creator_id),
          creator_name: text(c.creator_name),
          auth_uid: text(c.auth_uid),
          is_active: c.is_active !== false,
          default_discount_type: text(c.default_discount_type),
          default_discount_value: Number(c.default_discount_value) || 0,
        })),
        users: ((await db.listAll('users')) || []).map((r) => ({
          firebase_uid: text(r.data.firebase_uid),
          email: text(r.data.email),
          phone: text(r.data.phone),
          full_name: text(r.data.full_name) || text(r.data.display_name),
          default_pincode: text(r.data.default_pincode),
        })),
        write_configured: missing.length === 0,
        missing_write_env: missing,
      });
    }

    if (parsed.action === 'quote' && request.method === 'POST') {
      const body = await readJSON(request);
      const quote = await computeQuote(body, { db, env: env as NodeJS.ProcessEnv, fetchImpl, now: ts });
      return json({ user, ...quote });
    }

    if (parsed.action === 'list' && request.method === 'GET') {
      const all = (await db.listAll('orders')) || [];
      let orders = all.map((r) => ({ record_id: r.id, ...normaliseOrderRow(r.data), date: orderDate(r.data) }));
      const q = text(new URL(request.url).searchParams.get('q')).toLowerCase();
      const status = text(new URL(request.url).searchParams.get('status')).toUpperCase();
      const coupon = text(new URL(request.url).searchParams.get('coupon')).toUpperCase();
      const creator = text(new URL(request.url).searchParams.get('creator'));
      if (status) orders = orders.filter((o) => o.order_status === status);
      if (coupon) orders = orders.filter((o) => normaliseCode(o.coupon_code).includes(coupon));
      if (creator) orders = orders.filter((o) => o.creator_id === creator);
      if (q) {
        orders = orders.filter((o) =>
          [o.order_id, o.order_number, o.customer_name, o.customer_phone, o.customer_email]
            .join(' ')
            .toLowerCase()
            .includes(q),
        );
      }
      orders.sort((a, b) => Date.parse(b.date || '0') - Date.parse(a.date || '0'));
      return json({ user, orders, write_configured: missing.length === 0, missing_write_env: missing });
    }

    if (parsed.action === 'detail' && request.method === 'GET' && parsed.orderId) {
      const existing = (await db.list('orders', { order_id: parsed.orderId })) || [];
      if (!existing[0]) throw new HttpError(404, 'not_found', 'Order not found.');
      const items = await itemsForOrder(db, parsed.orderId);
      return json({
        user,
        order: { record_id: existing[0].id, ...normaliseOrderRow(existing[0].data), date: orderDate(existing[0].data) },
        items,
        write_configured: missing.length === 0,
        missing_write_env: missing,
      });
    }

    if (parsed.action === 'detail' && request.method === 'PATCH' && parsed.orderId) {
      const body = await readJSON(request);
      const result = await saveOrder(body, {
        db,
        env: env as NodeJS.ProcessEnv,
        fetchImpl,
        now: ts,
        editing: true,
        orderId: parsed.orderId,
      });
      return json(result);
    }

    if (parsed.action === 'list' && request.method === 'POST') {
      const body = await readJSON(request);
      const result = await saveOrder(body, {
        db,
        env: env as NodeJS.ProcessEnv,
        fetchImpl,
        now: ts,
        editing: false,
      });
      return json(result);
    }

    return json({ error: { code: 'method', message: 'Not allowed.' } }, 405);
  } catch (e) {
    if (e instanceof HttpError) return fail(e);
    log('Admin orders failed: ' + ((e as Error)?.name || 'error'));
    return json({ error: { code: 'unavailable', message: 'EXEQRA didn’t answer. Try again in a minute.' } }, 502);
  }
}