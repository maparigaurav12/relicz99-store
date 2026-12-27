// Checks the coupon a signed-in shopper applied, against EXEQRA's public "Public Active Coupons" view, and works out the
// discount on the server. The browser's own discount_amount is never trusted: coupons need a signed-in shopper, so a
// signed-out enquiry (or a coupon that isn't valid for this bag) is recorded with no discount and no coupon.
// Field names are EXEQRA's: coupon_id, code, coupon_type, creator_id, discount_type, discount_value, min_order_amount,
// max_discount_amount, starts_at, ends_at, usage_limit, used_count, is_active, description.

import { campaignsView, productsLinkView, fetchView, resolveCouponEligibility } from './matchdayRefs.mjs';

export const COUPONS_VIEW = 'vw_7a7c74a0c03ab585';
const CODE = /^[A-Z0-9][A-Z0-9_-]{1,23}$/;
const round = n => Math.round(n * 100) / 100;
const text = v => typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
export const normaliseCode = v => text(v).toUpperCase().replace(/\s+/g, '');

// The codes the shop sent: coupon_code (one code, or several separated by commas) and/or coupon_codes (a list).
export function codesFrom(body) {
  const raw = [...(Array.isArray(body.coupon_codes) ? body.coupon_codes : []), ...text(body.coupon_code).split(',')];
  return [...new Set(raw.map(normaliseCode).filter(c => CODE.test(c)))].slice(0, 3);
}

// A date without a time covers the whole day in India: it starts at 00:00 and expires at 23:59:59.
const moment = (v, end) => { const s = text(v); return s ? Date.parse(/^\d{4}-\d\d-\d\d$/.test(s) ? s + (end ? 'T23:59:59+05:30' : 'T00:00:00+05:30') : s) : NaN; };

export function couponsViewUrl(env = {}) {
  const base = (env.EXEQRA_BASE_URL?.trim() || 'https://api.exeqra.com').replace(/\/+$/, '').replace(/\/api$/i, '');
  const view = env.EXEQRA_COUPONS_VIEW?.trim() || COUPONS_VIEW;
  return base + '/api/public/views/' + encodeURIComponent(view) + '/query';
}

export async function fetchCoupons(env, fetchImpl = globalThis.fetch) {
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const res = await fetchImpl(couponsViewUrl(env), { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ page, limit: 50 }), redirect: 'error', signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error('coupons view answered ' + res.status);
    const data = await res.json(), records = Array.isArray(data?.records) ? data.records : [];
    all.push(...records.map(r => r?.data || r).filter(d => d && typeof d === 'object'));
    if (records.length < 50 || (Number.isFinite(data.total) && page * 50 >= data.total)) break;
  }
  return all;
}

// Product ids a coupon is restricted to (eligible_product_ids: a comma-separated string, a JSON list or an array). Empty means the whole bag.
export function eligibleIds(c) {
  const v = c?.eligible_product_ids;
  const one = x => typeof x === 'object' && x ? text(x.product_id ?? x.id) : text(x);
  if (Array.isArray(v)) return [...new Set(v.flatMap(x => Array.isArray(x) ? eligibleIds({ eligible_product_ids: x }) : [one(x)]).filter(Boolean).map(s => s.toUpperCase()))];
  const s = text(v);
  if (!s) return [];
  if (s.startsWith('[')) { try { return eligibleIds({ eligible_product_ids: JSON.parse(s) }); } catch {} }
  return [...new Set(s.split(/[,;|]/).map(x => x.trim().replace(/^["']|["']$/g, '').toUpperCase()).filter(Boolean))];
}

// What one EXEQRA coupon takes off this order, or null when it can't be used.
// items: [{ product_id, line_total }]. A coupon with eligible_product_ids only discounts the matching items.
export function discountFor(c, subtotal, now = Date.now(), items = null) {
  if (!c || c.is_active === false) return null;
  const limit = Number(c.usage_limit) || 0;
  if (limit > 0 && Number(c.used_count) >= limit) return null;
  const starts = moment(c.starts_at), ends = moment(c.ends_at, true);
  if (!Number.isNaN(starts) && now < starts) return null;
  if (!Number.isNaN(ends) && now > ends) return null;
  if (!(subtotal > 0) || subtotal < (Number(c.min_order_amount) || 0)) return null;
  const only = eligibleIds(c);
  if (only.length) {
    if (!Array.isArray(items)) return null; // without the order's items, a product-restricted coupon can't be checked
    const eligible = round(items.filter(i => only.includes(text(i.product_id).toUpperCase())).reduce((s, i) => s + (Number(i.line_total) || 0), 0));
    if (!(eligible > 0)) return null; // none of the jerseys in the order are part of this match
    subtotal = eligible;
  }
  const value = Number(c.discount_value) || 0;
  if (!(value > 0)) return null;
  const percent = /PERCENT/i.test(text(c.discount_type));
  const cap = Number(c.max_discount_amount) > 0 ? Number(c.max_discount_amount) : Infinity;
  const discount = round(Math.min(subtotal, cap, percent ? Math.round(subtotal * value / 100) : value));
  return discount > 0 ? discount : null;
}

// Returns { coupon_id, coupon_code, discount_amount } for the first code that is valid for this subtotal, or null.
export async function resolveCoupon(body, { signedIn, subtotal, items = null, env = process.env, fetch = globalThis.fetch, log = console.error, now = Date.now() }) {
  const codes = codesFrom(body);
  if (!codes.length || !signedIn) return null;
  let list;
  try { list = await fetchCoupons(env, fetch); } catch (e) { log('EXEQRA coupons view didn’t answer, so the enquiry is recorded without a coupon: ' + (e?.name || 'error')); return null; }
  for (const code of codes) {
    let c = list.find(x => normaliseCode(x.code) === code);
    if (c) c = await withMatchdayEligibility(c, env, fetch, log);
    const discount = discountFor(c, subtotal, now, items);
    if (discount) return { coupon_id: text(c.coupon_id), coupon_code: code, discount_amount: discount, ...(text(c.campaign_id) && { campaign_id: text(c.campaign_id) }) };
  }
  return null;
}

// Matchday coupons: which jerseys they cover comes from the normalized references. The campaign that references this coupon
// (Matchday Campaigns.coupon_id) owns it, and its active Matchday Campaign Products links are the eligible jerseys.
// The coupon's own eligible_product_ids is only used when that campaign has no active links, or the views can't be read.
async function withMatchdayEligibility(c, env, fetch, log) {
  try {
    const [campaigns, mappings] = await Promise.all([fetchView(env, campaignsView(env), fetch), fetchView(env, productsLinkView(env), fetch)]);
    return resolveCouponEligibility([c], campaigns, mappings)[0];
  } catch (e) {
    log('EXEQRA matchday references didn’t answer, so the coupon’s own eligible jerseys are used: ' + (e?.name || 'error'));
    return c;
  }
}
