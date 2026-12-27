// Records a WhatsApp enquiry order in EXEQRA through the "Record WhatsApp Enquiry Order" workflow.
// The ingest token stays on the server: it is read from EXEQRA_ORDER_INGEST_TOKEN and never sent to, or logged for, the browser.
// Shared by the standalone server (server/src/app.mjs) and the Vercel function (api/whatsapp-enquiry.js). No packages needed.
import { HttpError, createLimiter, originAllowed, readJSON } from '../http.mjs';
import { createFirebaseVerifier } from '../auth.mjs';
import { resolveCoupon } from '../coupons.mjs';

export const DEFAULT_WORKFLOW_URL = 'https://api.exeqra.com/api/ingest/workflows/wka_ab3b957ff55ad217';
const MAX_ITEMS = 20, MAX_QUANTITY = 100, MAX_PRICE = 10_000_000;
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const SHOP = ['https://relicz99.com', 'https://www.relicz99.com'];

const text = (v, max) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
const round = n => Math.round(n * 100) / 100;
function bad(field, message) { throw new HttpError(400, 'invalid', message, { [field]: message }); }
function amount(v, field, fallback) {
  if (v === undefined || v === null || v === '') return fallback;
  const n = typeof v === 'number' || typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > MAX_PRICE * MAX_ITEMS) bad(field, field + ' must be a number, 0 or more.');
  return round(n);
}
const idOr = (v, field, make) => {
  const s = text(v, 65);
  if (!s) return make();
  if (!ID.test(s)) bad(field, field + ' may only use letters, numbers, dots, dashes, underscores and colons.');
  return s;
};

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I, so an order number is easy to read out
function random(n) {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return [...bytes].map(b => ALPHABET[b % ALPHABET.length]).join('');
}
// The day in India, where the shop is.
const day = now => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now).replace(/-/g, '');

// Checks what the shop sent and builds the exact { data: {...} } body EXEQRA expects.
// Totals are worked out again here from the items, so they always add up, whatever the browser sent.
export function buildEnquiry(body, now = new Date()) {
  if (!Array.isArray(body.items) || !body.items.length) bad('items', 'Send at least one item.');
  if (body.items.length > MAX_ITEMS) bad('items', 'Send at most ' + MAX_ITEMS + ' items.');
  const order_id = idOr(body.order_id, 'order_id', () => 'ORD-' + day(now) + '-' + random(6));
  const order_number = idOr(body.order_number, 'order_number', () => 'R99-' + random(6));

  const items = body.items.map((raw, i) => {
    const at = 'items[' + i + '].';
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) bad('items[' + i + ']', 'Each item must be an object.');
    const product_id = text(raw.product_id, 64), product_name = text(raw.product_name, 200);
    if (!product_id) bad(at + 'product_id', 'Each item needs a product_id.');
    if (!product_name) bad(at + 'product_name', 'Each item needs a product_name.');
    const quantity = Number(raw.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) bad(at + 'quantity', 'Each item needs a whole quantity of 1 or more.');
    const unit_price = typeof raw.unit_price === 'number' || (typeof raw.unit_price === 'string' && raw.unit_price.trim()) ? Number(raw.unit_price) : NaN;
    if (!Number.isFinite(unit_price) || unit_price < 0 || unit_price > MAX_PRICE) bad(at + 'unit_price', 'Each item needs a unit_price of 0 or more.');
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
      line_total: round(unit_price * quantity)
    };
  });

  const subtotal = round(items.reduce((s, i) => s + i.line_total, 0));
  amount(body.discount_amount, 'discount_amount', 0); // still checked for shape, but never trusted: the discount comes from the coupon check below
  const discount_amount = 0;
  const shipping_amount = amount(body.shipping_amount, 'shipping_amount', 0);
  const currency = text(body.currency, 3).toUpperCase();
  let source_url = text(body.source_url, 500);
  if (source_url && !/^https?:\/\/[^\s]+$/i.test(source_url)) source_url = '';

  return { data: {
    order_id,
    order_number,
    customer_name: text(body.customer_name, 120),
    customer_phone: text(body.customer_phone, 32),
    customer_email: text(body.customer_email, 200),
    shipping_address: text(body.shipping_address, 500),
    city: text(body.city, 100),
    pincode: text(body.pincode, 12),
    currency: /^[A-Z]{3}$/.test(currency) ? currency : 'INR',
    subtotal,
    discount_amount,
    shipping_amount,
    total_amount: round(subtotal - discount_amount + shipping_amount),
    item_count: items.reduce((s, i) => s + i.quantity, 0),
    whatsapp_message: text(body.whatsapp_message, 4000),
    notes: text(body.notes, 1000),
    source_url,
    items
  } };
}

// The signed-in shopper's Firebase id, checked from their ID token, so the order can be matched to their Users record
// (the referral bonus workflow does this). A firebase_uid in the body is never trusted. Signed out, or a token that
// doesn't check out, the order is recorded exactly as before, without firebase_uid.
let verifier, verifierFor = '', verifierFetch;
async function signedInUid(request, env, fetchImpl) {
  const token = /^Bearer ([^\s]+)$/.exec(request.headers.get('authorization') || '')?.[1];
  const projectId = ['FIREBASE_PROJECT_ID', 'NEXT_PUBLIC_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_PROJECT_ID', 'PUBLIC_FIREBASE_PROJECT_ID'].flatMap(n => [env[n], process.env[n]]).find(v => typeof v === 'string' && v.trim())?.trim();
  if (!token || !projectId) return '';
  if (!verifier || verifierFor !== projectId || verifierFetch !== fetchImpl) { verifier = createFirebaseVerifier({ projectId, fetch: fetchImpl }); verifierFor = projectId; verifierFetch = fetchImpl; }
  try { return (await verifier(token)).uid || ''; } catch { return ''; }
}
const limit = createLimiter(20); // each visitor may record 20 enquiries a minute, per running copy

// Answers POST /api/whatsapp-enquiry. `checkOrigin` is for hosts that don't check origins themselves (Vercel).
export async function recordEnquiry(request, { env = process.env, fetch = globalThis.fetch, checkOrigin = false, log = console.error } = {}) {
  const origin = request.headers.get('origin');
  const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  if (checkOrigin && origin) {
    const list = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    let same = false;
    try { same = new URL(origin).host === (request.headers.get('x-forwarded-host') || request.headers.get('host') || new URL(request.url).host); } catch {}
    const ok = same || (list.length ? originAllowed(origin, list) : SHOP.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
    headers.vary = 'Origin';
    if (!ok) return Response.json({ error: { code: 'origin', message: 'This site can’t use this server.' } }, { status: 403, headers });
    headers['access-control-allow-origin'] = origin;
  }
  if (checkOrigin && request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'Content-Type, Authorization', 'access-control-max-age': '600' } });

  try {
    if (request.method !== 'POST') throw new HttpError(405, 'method', 'Not allowed.');
    const body = await readJSON(request);
    const enquiry = buildEnquiry(body);
    const uid = await signedInUid(request, env, fetch);
    if (uid) enquiry.data.firebase_uid = uid;
    // Coupons need a signed-in shopper. The server checks the code against EXEQRA and sets coupon_id, coupon_code and discount_amount itself.
    const coupon = await resolveCoupon(body, { signedIn: Boolean(uid), subtotal: enquiry.data.subtotal, items: enquiry.data.items, env, fetch, log });
    if (coupon) {
      const d = enquiry.data;
      if (coupon.coupon_id) d.coupon_id = coupon.coupon_id;
      d.coupon_code = coupon.coupon_code;
      d.discount_amount = coupon.discount_amount;
      d.total_amount = round(d.subtotal - coupon.discount_amount + d.shipping_amount);
    }
    const token = env.EXEQRA_ORDER_INGEST_TOKEN?.trim() || env.EXEQRA_ORDER_INGESTION_TOKEN?.trim(); // the owner named it EXEQRA_ORDER_INGESTION_TOKEN in Vercel
    if (!token) throw new HttpError(503, 'not_configured', 'Recording enquiries isn’t set up yet.');
    const url = env.EXEQRA_WHATSAPP_WORKFLOW_URL?.trim() || env.EXEQRA_ORDER_INGESTION_URL?.trim() || DEFAULT_WORKFLOW_URL;
    if (!/^https:\/\/[^/\s]+\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)) throw new HttpError(503, 'not_configured', 'Recording enquiries isn’t set up yet.');
    limit((request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'visitor');

    let res;
    try {
      res = await fetch(url, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(enquiry), redirect: 'error', signal: AbortSignal.timeout(8000) });
    } catch (e) {
      log('EXEQRA enquiry ingest didn’t answer: ' + e.name);
      throw new HttpError(502, 'unavailable', 'The enquiry couldn’t be recorded.');
    }
    if (!res.ok) {
      log('EXEQRA enquiry ingest failed (' + res.status + ')' + (res.status === 401 || res.status === 403 ? ': check EXEQRA_ORDER_INGEST_TOKEN' : ''));
      throw new HttpError(502, 'unavailable', 'The enquiry couldn’t be recorded.');
    }
    return Response.json({ ok: true, order_id: enquiry.data.order_id, order_number: enquiry.data.order_number }, { status: 200, headers });
  } catch (e) {
    if (e instanceof HttpError) return Response.json({ error: { code: e.code, message: e.message, ...(e.fields && { fields: e.fields }) } }, { status: e.status, headers });
    log('Enquiry handler failed: ' + (e?.name || 'error'));
    return Response.json({ error: { code: 'unavailable', message: 'The enquiry couldn’t be recorded.' } }, { status: 500, headers });
  }
}
