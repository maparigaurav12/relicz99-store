import { HttpError, createLimiter, originAllowed, readJSON } from '@/lib/http';
import { createFirebaseVerifier, type AuthUser } from '@/lib/auth';
import { resolveCoupon } from '@/lib/coupons';
import type { ExeqraDb } from '@/lib/exeqra-records';
import { withoutReservedLines } from '@/lib/order-extras';
import { cleanPhone } from '@/lib/profile';

export const DEFAULT_WORKFLOW_URL = 'https://api.exeqra.com/api/ingest/workflows/wka_ab3b957ff55ad217';
const MAX_ITEMS = 20;
const MAX_QUANTITY = 100;
const MAX_PRICE = 10_000_000;
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const SHOP = ['https://relicz99.com', 'https://www.relicz99.com'];

const text = (v: unknown, max?: number) =>
  (typeof v === 'string'
    ? v
    : typeof v === 'number' && Number.isFinite(v)
      ? String(v)
      : ''
  )
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .trim()
    .slice(0, max);
const round = (n: number) => Math.round(n * 100) / 100;
function bad(field: string, message: string): never {
  throw new HttpError(400, 'invalid', message, { [field]: message });
}
function amount(v: unknown, field: string, fallback: number) {
  if (v === undefined || v === null || v === '') return fallback;
  const n = typeof v === 'number' || typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > MAX_PRICE * MAX_ITEMS) {
    bad(field, field + ' must be a number, 0 or more.');
  }
  return round(n);
}
const idOr = (v: unknown, field: string, make: () => string) => {
  const s = text(v, 65);
  if (!s) return make();
  if (!ID.test(s)) bad(field, field + ' may only use letters, numbers, dots, dashes, underscores and colons.');
  return s;
};

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function random(n: number) {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('');
}
const day = (now: Date) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(now)
    .replace(/-/g, '');

export function buildEnquiry(body: Record<string, unknown>, now = new Date()) {
  if (!Array.isArray(body.items) || !body.items.length) bad('items', 'Send at least one item.');
  if (body.items.length > MAX_ITEMS) bad('items', 'Send at most ' + MAX_ITEMS + ' items.');
  const order_id = idOr(body.order_id, 'order_id', () => 'ORD-' + day(now) + '-' + random(6));
  const order_number = idOr(body.order_number, 'order_number', () => 'R99-' + random(6));

  const items = (body.items as Record<string, unknown>[]).map((raw, i) => {
    const at = 'items[' + i + '].';
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      bad('items[' + i + ']', 'Each item must be an object.');
    }
    const product_id = text(raw.product_id, 64);
    const product_name = text(raw.product_name, 200);
    if (!product_id) bad(at + 'product_id', 'Each item needs a product_id.');
    if (!product_name) bad(at + 'product_name', 'Each item needs a product_name.');
    const quantity = Number(raw.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      bad(at + 'quantity', 'Each item needs a whole quantity of 1 or more.');
    }
    const unit_price =
      typeof raw.unit_price === 'number' ||
      (typeof raw.unit_price === 'string' && raw.unit_price.trim())
        ? Number(raw.unit_price)
        : NaN;
    if (!Number.isFinite(unit_price) || unit_price < 0 || unit_price > MAX_PRICE) {
      bad(at + 'unit_price', 'Each item needs a unit_price of 0 or more.');
    }
    const variant_id = text(raw.variant_id, 64);
    return {
      order_item_id: idOr(raw.order_item_id, at + 'order_item_id', () => order_id + '-' + (i + 1)),
      product_id,
      ...(variant_id && { variant_id }),
      product_name,
      sku: text(raw.sku, 64),
      size: text(raw.size, 20),
      color: text(raw.color, 60),
      quantity,
      unit_price: round(unit_price),
      line_total: round(unit_price * quantity),
    };
  });

  const subtotal = round(items.reduce((s, i) => s + i.line_total, 0));
  amount(body.discount_amount, 'discount_amount', 0);
  const discount_amount = 0;
  const shipping_amount = amount(body.shipping_amount, 'shipping_amount', 0);
  const currency = text(body.currency, 3).toUpperCase();
  let source_url = text(body.source_url, 500);
  if (source_url && !/^https?:\/\/[^\s]+$/i.test(source_url)) source_url = '';

  const customer_name = text(body.customer_name, 120);
  const customer_phone = text(body.customer_phone, 32);
  const customer_email = text(body.customer_email, 200);
  const pincode = text(body.pincode, 12);

  return {
    data: {
      order_id,
      order_number,
      ...(customer_name && { customer_name }),
      ...(customer_phone && { customer_phone }),
      ...(customer_email && { customer_email }),
      shipping_address: text(body.shipping_address, 500),
      city: text(body.city, 100),
      ...(pincode && { pincode }),
      currency: /^[A-Z]{3}$/.test(currency) ? currency : 'INR',
      subtotal,
      discount_amount,
      shipping_amount,
      total_amount: round(subtotal - discount_amount + shipping_amount),
      item_count: items.reduce((s, i) => s + i.quantity, 0),
      whatsapp_message: text(body.whatsapp_message, 4000),
      notes: withoutReservedLines(text(body.notes, 1000)),
      source_url,
      items,
    },
  };
}

let verifier: ReturnType<typeof createFirebaseVerifier> | undefined;
let verifierFor = '';
let verifierFetch: typeof fetch | undefined;

async function verifiedAuth(
  request: Request,
  env: NodeJS.ProcessEnv | Record<string, string | undefined>,
  fetchImpl: typeof fetch,
): Promise<AuthUser | null> {
  const token = /^Bearer ([^\s]+)$/.exec(request.headers.get('authorization') || '')?.[1];
  const projectId = [
    'FIREBASE_PROJECT_ID',
    'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
    'VITE_FIREBASE_PROJECT_ID',
    'PUBLIC_FIREBASE_PROJECT_ID',
  ]
    .flatMap((n) => [env[n as keyof typeof env], process.env[n]])
    .find((v) => typeof v === 'string' && v.trim())
    ?.trim();
  if (!token || !projectId) return null;
  if (!verifier || verifierFor !== projectId || verifierFetch !== fetchImpl) {
    verifier = createFirebaseVerifier({ projectId, fetch: fetchImpl });
    verifierFor = projectId;
    verifierFetch = fetchImpl;
  }
  try {
    const auth = await verifier(token);
    return auth?.uid ? auth : null;
  } catch {
    return null;
  }
}

const OPTIONAL_CUSTOMER = ['customer_name', 'customer_phone', 'customer_email', 'pincode'] as const;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const recentGuestOrders = new Map<string, { order_number: string; until: number }>();

function guestMeta(body: Record<string, unknown>, data: Record<string, unknown>) {
  const session = text(body.guest_session_id, 64);
  if (session && SESSION_ID.test(session)) data.guest_session_id = session;
  const device = text(body.device_type, 20).toLowerCase();
  if (device === 'mobile' || device === 'desktop' || device === 'unknown') data.device_type = device;
  let referrer = text(body.referrer, 500);
  if (referrer && !/^https?:\/\/[^\s]+$/i.test(referrer)) referrer = '';
  if (referrer) data.referrer = referrer;
}

function applyGuestCustomerFields(body: Record<string, unknown>, data: Record<string, unknown>) {
  delete data.firebase_uid;
  const flagged = body.customer_details_captured === true || body.customer_details_captured === false;
  const captured = body.customer_details_captured === true;
  if (flagged) data.customer_details_captured = captured;
  if (flagged || body.guest_session_id || body.device_type || body.referrer) guestMeta(body, data);

  if (!captured) {
    if (flagged) {
      delete data.customer_phone;
      delete data.customer_email;
      delete data.customer_name;
    }
    return;
  }

  const name = text(body.customer_name, 120);
  const phoneRaw = text(body.customer_phone, 32);
  const email = text(body.customer_email, 200);
  const fields: Record<string, string> = {};
  if (!name) fields.customer_name = 'Enter your full name.';
  const phone = phoneRaw ? cleanPhone(phoneRaw.startsWith('+') ? phoneRaw : '+91' + phoneRaw.replace(/^0+/, '')) || cleanPhone(phoneRaw) : null;
  if (!phoneRaw) fields.customer_phone = 'Enter your WhatsApp number.';
  else if (!phone) fields.customer_phone = 'Enter a 10-digit mobile number, or start with + and the country code.';
  if (email && !EMAIL.test(email)) fields.customer_email = 'Enter a valid email address, or leave this blank.';
  if (Object.keys(fields).length) {
    throw new HttpError(400, 'invalid', 'Check the marked fields.', fields);
  }
  data.customer_name = name;
  data.customer_phone = phone;
  if (email) data.customer_email = email.toLowerCase();
  else delete data.customer_email;
}

function omitEmptyOptionalCustomer(data: Record<string, unknown>) {
  for (const k of OPTIONAL_CUSTOMER) {
    if (k in data && !text(data[k], 500)) delete data[k];
  }
}

function applyLoggedInCustomerFields(
  body: Record<string, unknown>,
  data: Record<string, unknown>,
  auth: AuthUser,
  user: Record<string, unknown> | undefined,
) {
  if (!text(body.customer_email, 200)) {
    const v = text(user?.email, 200) || text(auth.email, 200);
    if (v) data.customer_email = v;
    else delete data.customer_email;
  }
  if (!text(body.customer_name, 120)) {
    const v =
      text(user?.full_name, 120) ||
      text(user?.display_name, 120) ||
      text(auth.name, 120);
    if (v) data.customer_name = v;
    else delete data.customer_name;
  }
  if (!text(body.customer_phone, 32)) {
    const v = text(user?.phone, 32) || text(auth.phone_number, 32);
    if (v) data.customer_phone = v;
    else delete data.customer_phone;
  }
  if (!text(body.pincode, 12)) {
    const v = text(user?.default_pincode, 12);
    if (v) data.pincode = v;
    else delete data.pincode;
  }
}
const limit = createLimiter(20);

export async function recordEnquiry(
  request: Request,
  {
    env = process.env,
    fetch: fetchImpl = globalThis.fetch,
    checkOrigin = false,
    log = console.error,
    db,
  }: {
    env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
    fetch?: typeof fetch;
    checkOrigin?: boolean;
    log?: (msg: string) => void;
    db?: ExeqraDb;
  } = {},
) {
  const origin = request.headers.get('origin');
  const headers: Record<string, string> = {
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  };
  if (checkOrigin && origin) {
    const list = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    let same = false;
    try {
      same =
        new URL(origin).host ===
        (
          request.headers.get('x-forwarded-host') ||
          request.headers.get('host') ||
          new URL(request.url).host
        )
          .split(',')[0]
          .trim();
    } catch {
      /* bad origin */
    }
    const ok =
      same ||
      (list.length
        ? originAllowed(origin, list)
        : SHOP.includes(origin) ||
          /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
    headers.vary = 'Origin';
    if (!ok) {
      return Response.json(
        { error: { code: 'origin', message: 'This site can’t use this server.' } },
        { status: 403, headers },
      );
    }
    headers['access-control-allow-origin'] = origin;
  }
  if (checkOrigin && request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...headers,
        'access-control-allow-methods': 'POST, OPTIONS',
        'access-control-allow-headers': 'Content-Type, Authorization',
        'access-control-max-age': '600',
      },
    });
  }

  try {
    if (request.method !== 'POST') throw new HttpError(405, 'method', 'Not allowed.');
    const body = await readJSON(request);
    const enquiry = buildEnquiry(body);
    const auth = await verifiedAuth(request, env, fetchImpl);
    const d = enquiry.data as Record<string, unknown>;
    if (auth) {
      d.firebase_uid = auth.uid;
      let user: Record<string, unknown> | undefined;
      if (db && env.EXEQRA_INGEST_TOKEN?.trim()) {
        try {
          user = (await db.list('users', { firebase_uid: auth.uid }))?.[0]?.data;
        } catch {
          /* fail open: use token claims */
        }
      }
      applyLoggedInCustomerFields(body, d, auth, user);
    } else {
      applyGuestCustomerFields(body, d);
    }
    omitEmptyOptionalCustomer(d);
    const coupon = await resolveCoupon(body, {
      signedIn: Boolean(auth),
      subtotal: enquiry.data.subtotal,
      items: enquiry.data.items,
      env,
      fetch: fetchImpl,
      log,
    });
    if (coupon) {
      if (coupon.coupon_id) d.coupon_id = coupon.coupon_id;
      d.coupon_code = coupon.coupon_code;
      d.discount_amount = coupon.discount_amount;
      d.total_amount = round(
        enquiry.data.subtotal - coupon.discount_amount + enquiry.data.shipping_amount,
      );
    }
    const token =
      env.EXEQRA_ORDER_INGEST_TOKEN?.trim() || env.EXEQRA_ORDER_INGESTION_TOKEN?.trim();
    if (!token) throw new HttpError(503, 'not_configured', 'Recording enquiries isn’t set up yet.');
    const url =
      env.EXEQRA_WHATSAPP_WORKFLOW_URL?.trim() ||
      env.EXEQRA_ORDER_INGESTION_URL?.trim() ||
      DEFAULT_WORKFLOW_URL;
    if (
      !/^https:\/\/[^/\s]+\//.test(url) &&
      !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)
    ) {
      throw new HttpError(503, 'not_configured', 'Recording enquiries isn’t set up yet.');
    }
    limit((request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'visitor');

    const suppliedOrderId = text(body.order_id, 65);
    if (suppliedOrderId) {
      const cached = recentGuestOrders.get(suppliedOrderId);
      if (cached && cached.until > Date.now()) {
        return Response.json(
          { ok: true, order_id: suppliedOrderId, order_number: cached.order_number },
          { status: 200, headers },
        );
      }
    }

    let res: Response;
    try {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + token,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify(enquiry),
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
    } catch (e) {
      log('EXEQRA enquiry ingest didn’t answer: ' + (e as Error).name);
      throw new HttpError(502, 'unavailable', 'The enquiry couldn’t be recorded.');
    }
    if (!res.ok) {
      log(
        'EXEQRA enquiry ingest failed (' +
          res.status +
          ')' +
          (res.status === 401 || res.status === 403 ? ': check EXEQRA_ORDER_INGEST_TOKEN' : ''),
      );
      throw new HttpError(502, 'unavailable', 'The enquiry couldn’t be recorded.');
    }
    if (suppliedOrderId) {
      recentGuestOrders.set(suppliedOrderId, {
        order_number: enquiry.data.order_number,
        until: Date.now() + 120_000,
      });
    }
    return Response.json(
      { ok: true, order_id: enquiry.data.order_id, order_number: enquiry.data.order_number },
      { status: 200, headers },
    );
  } catch (e) {
    if (e instanceof HttpError) {
      return Response.json(
        {
          error: {
            code: e.code,
            message: e.message,
            ...(e.fields && { fields: e.fields }),
          },
        },
        { status: e.status, headers },
      );
    }
    log('Enquiry handler failed: ' + ((e as Error)?.name || 'error'));
    return Response.json(
      { error: { code: 'unavailable', message: 'The enquiry couldn’t be recorded.' } },
      { status: 500, headers },
    );
  }
}