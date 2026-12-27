// Works out what a promo or creator code takes off. No page code in here, so it can be tested on its own.
// Rules live in data/coupons.json (see README.md). Items are [{ id, category, price, quantity }].
import { money } from './shared.js';

export const normaliseCode = value => String(value ?? '').trim().toUpperCase().replace(/\s+/g, '');
export const isCode = code => /^[A-Z0-9][A-Z0-9_-]{1,23}$/.test(code);

// A date without a time covers the whole day in India: it starts at 00:00 and expires at 23:59:59.
export const moment = (date, end) => Date.parse(/^\d{4}-\d\d-\d\d$/.test(date) ? date + (end ? 'T23:59:59+05:30' : 'T00:00:00+05:30') : date);

// Coupons need a signed-in shopper. `who` is { signedIn, userId }; anything else counts as signed out.
export const SIGN_IN_TO_USE = 'Sign in to apply coupon codes.';
export const signedInAs = who => Boolean(who && who.signedIn === true && who.userId);

export function evaluateCoupon(coupon, items, now = Date.now(), who) {
  const code = coupon?.code || '', no = (message, eligibleSubtotal = 0) => ({ ok: false, code, discount: 0, eligibleSubtotal, message, note: '' });
  if (!signedInAs(who)) return no(SIGN_IN_TO_USE);
  if (!coupon || !coupon.enabled) return no('We don’t recognise that code.');
  if (coupon.usedUp) return no(code + ' has been fully used.');
  if (coupon.startsAt && now < moment(coupon.startsAt)) return no(code + ' isn’t active yet.');
  if (coupon.expiresAt && now > moment(coupon.expiresAt, true)) return no(code + ' has expired.');
  // productIds holds EXEQRA product ids (R99-P001) for matchday coupons, or the shop's own numbers for built-in codes.
  const keys = i => [String(i.id), i.productId, i.slug, 'R99-P' + String(i.id).padStart(3, '0')].filter(Boolean).map(k => String(k).toUpperCase());
  const only = coupon.productIds?.length ? coupon.productIds.map(k => String(k).toUpperCase()) : null;
  const eligible = items.filter(i => (!coupon.categories?.length || coupon.categories.includes(i.category)) && (!only || keys(i).some(k => only.includes(k))));
  const subtotal = eligible.reduce((sum, i) => sum + i.price * i.quantity, 0);
  if (!subtotal) return no(!items.length ? code + ' is saved for your next jersey.' : coupon.productIds?.length ? code + ' doesn’t cover the jerseys in your bag.' : code + ' only covers ' + coupon.categories.join(' and ') + ' jerseys.');
  if (subtotal < (coupon.minCartValue || 0)) return no('Add ' + money(coupon.minCartValue - subtotal) + ' more' + (coupon.categories?.length ? ' of ' + coupon.categories.join(' or ') + ' jerseys' : '') + ' to use ' + code + '.', subtotal);
  const discount = Math.min(subtotal, coupon.maxDiscount > 0 ? coupon.maxDiscount : Infinity, coupon.type === 'percent' ? Math.round(subtotal * coupon.value / 100) : coupon.value);
  // A static site can't know who has ordered before or how often a code was used, so the store checks those.
  const note = coupon.firstOrderOnly ? 'First-order eligibility confirmed on WhatsApp.' : coupon.singleUsePerCustomer ? 'One use per customer, confirmed on WhatsApp.' : coupon.maxUses ? 'Limited uses, confirmed on WhatsApp.' : '';
  return { ok: true, code, discount, eligibleSubtotal: subtotal, message: discount ? code + ' applied' : 'Creator code ' + code + ' added', note };
}

// Two codes only work together when both allow it. Returns why a new code can't join, or ''.
export function stackError(coupon, applied) {
  const clash = applied.find(c => !c.stackable) || (applied.length && !coupon.stackable ? applied[0] : null);
  return clash ? coupon.code + ' can’t be combined with ' + clash.code + '. Remove ' + clash.code + ' to use it.' : '';
}

export function applyCoupons(coupons, codes, items, now = Date.now(), who) {
  const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0), used = [], results = [];
  if (!signedInAs(who)) return { subtotal, discount: 0, total: subtotal, codes: [], creator: '', results }; // signed out: no code counts, whatever is saved
  let discount = 0;
  for (const code of codes) {
    const coupon = coupons.find(c => c.code === code);
    if (!coupon) continue;
    const clash = stackError(coupon, used);
    const r = clash ? { ok: false, code, discount: 0, eligibleSubtotal: 0, message: clash, note: '' } : evaluateCoupon(coupon, items, now, who);
    if (r.ok) { r.discount = Math.min(r.discount, subtotal - discount); discount += r.discount; used.push(coupon); }
    results.push(r);
  }
  const creator = used.map(c => c.creatorCode === true ? c.code : c.creatorCode).find(Boolean) || '';
  return { subtotal, discount, total: subtotal - discount, codes: used.map(c => c.code), creator, results };
}
