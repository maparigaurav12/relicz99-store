import type { AuthUser } from '@/lib/auth';
import { safeURL } from '@/lib/exeqra-public';
import type { ExeqraDb, ExeqraRecord } from '@/lib/exeqra-records';
import { HttpError, readJSON } from '@/lib/http';
import { refValue } from '@/lib/matchday-refs';
import { cancellationOf, oneLine, trackingOf, withCancellationLine } from '@/lib/order-extras';

const chunks = <T>(a: T[], n: number) =>
  Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const text = (v: unknown) =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
const number = (v: unknown) =>
  v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v);

export const statusOf = (order: ExeqraRecord) =>
  text(order.data.order_status).toUpperCase().replace(/[\s-]+/g, '_');

async function listIn(
  db: ExeqraDb,
  name: 'orderItems' | 'products',
  key: string,
  values: string[],
) {
  const all = await Promise.all(
    chunks([...new Set(values)], 40).map((some) => db.list(name, { [key]: some })),
  );
  return all.flatMap((r) => r || []);
}

function inline(value: unknown) {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value.filter((i) => i && typeof i === 'object') : [];
}

function phoneForms(value: unknown) {
  const raw = text(value);
  const digits = raw.replace(/\D/g, '');
  if (!digits) return [];
  const local = /^(?:91|0)?([6-9]\d{9})$/.exec(digits)?.[1];
  return local ? [raw, '+91' + local, '91' + local, '0' + local, local] : [raw, '+' + digits, digits];
}

async function savedPhone(db: ExeqraDb, uid: string) {
  try {
    return text((await db.list('users', { firebase_uid: uid }))?.[0]?.data?.phone);
  } catch {
    return '';
  }
}

export type OrderWithItems = ExeqraRecord & { items: Record<string, unknown>[] };

export async function ordersOf(db: ExeqraDb, uid: string, auth: AuthUser): Promise<OrderWithItems[]> {
  const found = new Map<string, ExeqraRecord>();
  const take = (list: ExeqraRecord[] | null) => {
    for (const o of list || []) found.set(text(o.data.order_id) || o.id, o);
  };
  take(await db.list('orders', { firebase_uid: uid }));
  if (auth?.email) take(await db.list('orders', { customer_email: auth.email }));
  const phones = [
    ...new Set([...phoneForms(auth?.phone_number), ...phoneForms(await savedPhone(db, uid))]),
  ];
  if (phones.length) take(await db.list('orders', { customer_phone: phones }));
  const orders = [...found.values()];
  const lines = await listIn(
    db,
    'orderItems',
    'order_id',
    orders.map((o) => text(o.data.order_id)).filter(Boolean),
  );
  return orders.map((o) => {
    const own = lines
      .filter((l) => l.data.order_id === o.data.order_id)
      .map((l) => l.data);
    return { ...o, items: own.length ? own : inline(o.data.items) };
  });
}

const numberOf = (o: ExeqraRecord) => text(o.data.order_number) || text(o.data.order_id) || o.id;
const productIdOf = (i: Record<string, unknown>) => refValue(i.product_id, 'product_id');

const CANCELLABLE = new Set(['', 'ENQUIRY_SENT', 'PENDING', 'CONFIRMED', 'PAID']);

/** Orders matched only through the editable profile phone are not proof of ownership. */
function verifiedOwner(o: ExeqraRecord, auth: AuthUser) {
  const uid = text(o.data.firebase_uid);
  if (uid) return uid === auth.uid;
  const email = text(o.data.customer_email);
  if (auth.email && email && email.toLowerCase() === auth.email.toLowerCase()) return true;
  const phone = text(o.data.customer_phone);
  return Boolean(phone && phoneForms(auth.phone_number).includes(phone));
}

const canCancel = (o: ExeqraRecord, auth: AuthUser) => CANCELLABLE.has(statusOf(o)) && verifiedOwner(o, auth);

async function productsFor(db: ExeqraDb, orders: OrderWithItems[]) {
  const products = await listIn(
    db,
    'products',
    'product_id',
    orders.flatMap((o) => o.items.map(productIdOf)).filter(Boolean),
  );
  return new Map(products.map((p) => [text(p.data.product_id), p.data]));
}

function present(o: OrderWithItems, byId: Map<string, Record<string, unknown>>, auth: AuthUser) {
  const d = o.data;
  const status = statusOf(o);
  const owner = verifiedOwner(o, auth);
  const items = o.items
    .filter((i) => !text(i.product_name).startsWith('(Removed)'))
    .map((i) => {
      const p = byId.get(productIdOf(i));
      const quantity = number(i.quantity) || 1;
      const unit = number(i.unit_price);
      const line = number(i.line_total) ?? (unit === undefined ? undefined : unit * quantity);
      const image = safeURL(p?.primary_image_url);
      const color = text(i.color);
      return {
        product_name: text(i.product_name) || String(p?.product_name || 'Jersey'),
        slug: String(p?.slug || ''),
        size: text(i.size),
        quantity,
        ...(unit !== undefined && { unit_price: unit }),
        ...(line !== undefined && { line_total: line }),
        ...(image && { image }),
        ...(color && { color }),
      };
    });
  const subtotal = number(d.subtotal);
  const shipping = number(d.shipping_amount);
  const tracking = trackingOf(d);
  const cancellation = /CANCEL/.test(status) ? cancellationOf(d) : null;
  const address = owner
    ? Object.fromEntries(
        (
          [
            ['name', d.customer_name],
            ['phone', d.customer_phone],
            ['email', d.customer_email],
            ['line', d.shipping_address],
            ['city', d.city],
            ['pincode', d.pincode],
          ] as const
        )
          .map(([k, v]) => [k, text(v)])
          .filter(([, v]) => v),
      )
    : {};
  return {
    order_number: numberOf(o),
    placed_at: text(d.placed_at) || text(d.enquiry_sent_at) || '',
    order_status: status,
    total_amount: number(d.total_amount),
    currency: text(d.currency) || 'INR',
    ...(text(d.coupon_code) && { coupon_code: text(d.coupon_code) }),
    ...((number(d.discount_amount) ?? 0) > 0 && {
      discount_amount: number(d.discount_amount),
    }),
    ...(subtotal !== undefined && { subtotal }),
    ...(shipping !== undefined && { shipping_amount: shipping }),
    item_count: items.length ? items.reduce((n, i) => n + i.quantity, 0) : number(d.item_count) || 0,
    ...(text(d.channel) && { channel: text(d.channel) }),
    ...(Object.keys(address).length && { delivery: address }),
    ...(Object.keys(tracking).length && { tracking }),
    ...(cancellation && { cancellation }),
    can_cancel: canCancel(o, auth),
    items,
  };
}

export async function list({ db, auth }: { db: ExeqraDb; auth: AuthUser }) {
  const orders = await ordersOf(db, auth.uid, auth);
  const byId = await productsFor(db, orders);
  const shown = orders.map((o) => present(o, byId, auth));
  shown.sort((a, b) => (Date.parse(b.placed_at) || 0) - (Date.parse(a.placed_at) || 0));
  return { status: 200, body: { orders: shown } };
}

export async function cancel({ db, auth, request }: { db: ExeqraDb; auth: AuthUser; request: Request }) {
  const body = await readJSON(request);
  const wanted = text(body.order_number);
  if (!wanted) throw new HttpError(400, 'invalid', 'Choose an order to cancel.');
  const note = oneLine(body.note, 501);
  if (note.length < 3) {
    throw new HttpError(400, 'check_fields', 'Tell us why you’re cancelling.', { note: 'Add a short note.' });
  }
  if (note.length > 500) {
    throw new HttpError(400, 'check_fields', 'Keep your note under 500 characters.', { note: 'Too long.' });
  }
  const order = (await ordersOf(db, auth.uid, auth)).find((o) => numberOf(o) === wanted);
  if (!order) throw new HttpError(404, 'not_found', 'We couldn’t find that order.');
  if (!verifiedOwner(order, auth)) {
    throw new HttpError(403, 'not_owner', 'Message us on WhatsApp to cancel this order.');
  }
  if (!CANCELLABLE.has(statusOf(order))) {
    throw new HttpError(409, 'not_cancellable', 'This order can no longer be cancelled here. Message us on WhatsApp.');
  }
  const patch = {
    order_status: 'CANCELLED',
    notes: withCancellationLine(order.data.notes, note, new Date().toISOString()),
  };
  await db.merge('orders', order.id, patch);
  const updated = { ...order, data: { ...order.data, ...patch } };
  const byId = await productsFor(db, [updated]);
  return { status: 200, body: { order: present(updated, byId, auth) } };
}