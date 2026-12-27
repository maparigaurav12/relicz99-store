// The bag: what's in it, the codes on it, and the panel that shows it. Only ids, sizes and quantities are stored, so prices are always today's.
import { esc, money, priceOf, waLink, bagMessage } from './shared.js';
import { $, $$, root, catalog, load, loadList, save, photoHTML, setError, contactError } from './ui.js';
import { applyCoupons, evaluateCoupon, stackError, normaliseCode, isCode, signedInAs, SIGN_IN_TO_USE, moment } from './coupons.js';
import { openDialog } from './ui.js';
import { attribution, forget } from './attribution.js';
import { setBadge } from './wishlist.js';
import * as analytics from './analytics.js';

const MAX_LINES = 20; // keeps the WhatsApp link short enough to open
const MAX_QUANTITY = 10;
const keyOf = l => l.id + '-' + l.size;

export const bag = () => loadList('bag').filter(l => l && Number.isInteger(l.id) && typeof l.size === 'string' && l.quantity >= 1).map(l => ({ id: l.id, size: l.size, quantity: Math.min(MAX_QUANTITY, Math.floor(l.quantity)) }));
export const bagCount = () => bag().reduce((n, l) => n + l.quantity, 0);
export const syncBag = () => setBadge('cart', bagCount(), 'Bag');

// Adds jerseys, joining a line that already has the same jersey and size. Returns what to tell the shopper.
export function addToBag({ id, size, quantity }, max = MAX_QUANTITY) {
  const lines = bag(), same = lines.find(l => l.id === id && l.size === size);
  if (same) {
    const before = same.quantity;
    same.quantity = Math.min(max, same.quantity + quantity);
    save('bag', lines);
    return same.quantity === before + quantity ? '' : 'You can order up to ' + max + ' of one size. Your bag has ' + same.quantity + '.';
  }
  if (lines.length >= MAX_LINES) return 'Your bag is full. Order it first, or remove a jersey.';
  save('bag', [...lines, { id, size, quantity }]);
  return '';
}

/* Codes */
let coupons = [], couponPromise;
export const codes = () => loadList('codes').filter(isCode);
// Codes come from EXEQRA's public "Public Active Coupons" view when the shop is connected to it; otherwise from the built assets/coupons.json.
const couponView = (() => { try { const c = JSON.parse(document.getElementById('exeqra')?.textContent || 'null'); return c?.baseUrl && c.views?.coupons ? { url: c.baseUrl.replace(/\/+$/, '') + '/api/public/views/' + encodeURIComponent(c.views.coupons) + '/query', token: c.viewToken || '' } : null; } catch { return null; } })();
const when = v => typeof v === 'string' && v ? v : undefined;
// One EXEQRA coupon record as the code rules in coupons.js expect it.
export function exeqraCoupon(record) {
  const d = record?.data || record || {}, text = v => typeof v === 'string' ? v.trim() : '';
  const kind = text(d.discount_type).toUpperCase(), limit = Number(d.usage_limit) || 0;
  const eligibleIds = v => {
    const one = x => x && typeof x === 'object' ? text(x.product_id ?? x.id) : typeof x === 'number' ? String(x) : text(x);
    if (Array.isArray(v)) return [...new Set(v.flatMap(x => Array.isArray(x) ? eligibleIds(x) : [one(x)]).filter(Boolean).map(x => x.toUpperCase()))];
    const s = text(v);
    if (!s) return [];
    if (s.startsWith('[')) { try { return eligibleIds(JSON.parse(s)); } catch {} }
    return [...new Set(s.split(/[,;|]/).map(x => x.trim().replace(/^["']|["']$/g, '').toUpperCase()).filter(Boolean))];
  };
  return {
    couponId: text(d.coupon_id) || (typeof d.coupon_id === 'number' ? String(d.coupon_id) : ''),
    description: text(d.description), couponType: text(d.coupon_type).toUpperCase(),
    code: normaliseCode(d.code), type: /PERCENT/.test(kind) ? 'percent' : 'fixed', value: Number(d.discount_value) || 0,
    ...(Number(d.min_order_amount) > 0 && { minCartValue: Number(d.min_order_amount) }),
    ...(Number(d.max_discount_amount) > 0 && { maxDiscount: Number(d.max_discount_amount) }),
    ...(when(d.starts_at) && { startsAt: d.starts_at }), ...(when(d.ends_at) && { expiresAt: d.ends_at }),
    ...(Number(d.usage_limit) > 0 && { maxUses: Number(d.usage_limit) }),
    ...((d.creator_id || /CREATOR/i.test(text(d.coupon_type))) && { creatorCode: true }),
    // Matchday coupons: restricted to the match's jerseys (eligible_product_ids), tied to a campaign.
    ...(eligibleIds(d.eligible_product_ids).length && { productIds: eligibleIds(d.eligible_product_ids), matchday: true }),
    ...(text(d.campaign_id) && { campaignId: text(d.campaign_id), matchday: true }),
    ...(/MATCHDAY/i.test(text(d.coupon_type)) && { matchday: true }),
    stackable: d.stackable === true && !eligibleIds(d.eligible_product_ids).length && !text(d.campaign_id) && !/MATCHDAY/i.test(text(d.coupon_type)), enabled: d.is_active !== false,
    ...(limit > 0 && Number(d.used_count) >= limit && { usedUp: true })
  };
}
// Matchday coupons: the jerseys a code covers come from the normalized EXEQRA references. The campaign whose coupon_id
// references the coupon owns it, and that campaign's active "Matchday Campaign Products" links are the eligible jerseys.
// The coupon's own eligible_product_ids is only used when the campaign has no active links or the views can't be read.
const exeqraConfig = (() => { try { return JSON.parse(document.getElementById('exeqra')?.textContent || 'null'); } catch { return null; } })();
const viewUrl = key => exeqraConfig?.baseUrl && exeqraConfig.views?.[key] ? exeqraConfig.baseUrl.replace(/\/+$/, '') + '/api/public/views/' + encodeURIComponent(exeqraConfig.views[key]) + '/query' : '';
const refText = v => {
  if (Array.isArray(v)) return v.length ? refText(v[0]) : '';
  if (v && typeof v === 'object') { const d = v.data && typeof v.data === 'object' ? v.data : v; return refText(d.coupon_id ?? d.campaign_id ?? d.product_id ?? d.value ?? d.id ?? ''); }
  return typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
};
const sameRef = (a, b) => Boolean(a && b) && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
async function viewRecords(url) {
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const r = await fetch(url, { method: 'POST', credentials: 'omit', signal: AbortSignal.timeout(10000), headers: { 'Content-Type': 'application/json', ...(exeqraConfig.viewToken && { Authorization: 'Bearer ' + exeqraConfig.viewToken }) }, body: JSON.stringify({ page, limit: 100 }) });
    if (!r.ok) throw new Error(r.status);
    const data = await r.json(), records = Array.isArray(data?.records) ? data.records : [];
    all.push(...records.map(x => x?.data || x).filter(x => x && typeof x === 'object'));
    if (records.length < 100 || (Number.isFinite(data.total) && page * 100 >= data.total)) break;
  }
  return all;
}
let refsPromise;
function matchdayRefs() {
  const campaignsUrl = viewUrl('matchdayCampaigns'), linksUrl = viewUrl('matchdayCampaignProducts');
  if (!campaignsUrl || !linksUrl) return Promise.resolve(null);
  refsPromise ||= Promise.all([viewRecords(campaignsUrl), viewRecords(linksUrl)]).then(([campaigns, links]) => ({ campaigns, links })).catch(() => { refsPromise = undefined; return null; });
  return refsPromise;
}
export function applyMatchdayRefs(list, refs) {
  if (!refs) return list;
  const byCampaign = new Map();
  for (const m of refs.links) {
    if (m.is_active === false || /^(false|no|0)$/i.test(String(m.is_active ?? ''))) continue;
    const c = refText(m.campaign_id && typeof m.campaign_id === 'object' ? (m.campaign_id.campaign_id ?? m.campaign_id) : m.campaign_id), p = refText(m.product_id && typeof m.product_id === 'object' ? (m.product_id.product_id ?? m.product_id) : m.product_id);
    if (!c || !p) continue;
    if (!byCampaign.has(c)) byCampaign.set(c, []);
    if (!byCampaign.get(c).includes(p.toUpperCase())) byCampaign.get(c).push(p.toUpperCase());
  }
  return list.map(coupon => {
    if (!coupon.matchday) return coupon;
    const owner = refs.campaigns.find(k => sameRef(refText(k.coupon_id), coupon.couponId) || sameRef(refText(k.coupon_id), coupon.code))
      || (coupon.campaignId ? refs.campaigns.find(k => sameRef(refText(k.campaign_id), coupon.campaignId)) : null);
    const ids = owner && byCampaign.get(refText(owner.campaign_id));
    return ids?.length ? { ...coupon, productIds: ids, matchday: true } : coupon;
  });
}
async function fetchCoupons() {
  if (!couponView) {
    const r = await fetch(root + 'assets/coupons.json');
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const r = await fetch(couponView.url, { method: 'POST', credentials: 'omit', signal: AbortSignal.timeout(10000), headers: { 'Content-Type': 'application/json', ...(couponView.token && { Authorization: 'Bearer ' + couponView.token }) }, body: JSON.stringify({ page, limit: 50 }) });
    if (!r.ok) throw new Error(r.status);
    const data = await r.json(), records = Array.isArray(data?.records) ? data.records : [];
    all.push(...records.map(exeqraCoupon).filter(c => c.code));
    if (records.length < 50 || (Number.isFinite(data.total) && page * 50 >= data.total)) break;
  }
  return all;
}
export function loadCoupons({ fresh = false } = {}) {
  if (fresh) couponPromise = undefined; // the coupons list asks EXEQRA again each time it opens
  couponPromise ||= Promise.all([fetchCoupons(), matchdayRefs()]).then(([list, refs]) => (coupons = applyMatchdayRefs(list, refs))).catch(e => { couponPromise = undefined; throw e; });
  return couponPromise;
}
// Coupons the "View coupons" list may show: switched on, not used up, and not a creator or private code.
export const listableCoupon = c => c.enabled && !c.usedUp && !c.creatorCode && !/PRIVATE|HIDDEN|CREATOR/.test(c.couponType || '') && c.isPublic !== false;
/* Who is signed in. Coupons only count for a signed-in shopper, so until Firebase says who is here, nobody is.
   When sign-in isn't set up (no #auth on the page), nobody can be signed in and coupons stay locked. */
const authTag = document.getElementById('auth');
let who = { signedIn: false, userId: '' }, watching;
// Whether shoppers can sign in at all: built-in settings, or /api/auth-config on the deployment. Unknown until checked.
let signInOpen = (() => { try { return Boolean(JSON.parse(authTag?.textContent || 'null')?.firebase?.apiKey); } catch { return false; } })();
let checking;
export const couponAccess = () => who;
const OWNER = 'coupon-owner'; // the account that last had coupons unlocked here, so signing out can clear them
function watchSignIn() {
  if (!authTag) return Promise.resolve();
  if (!signInOpen) { // settings come from /api/auth-config: find out first, and stay locked if sign-in is off
    checking ||= import('./auth.js').then(m => m.authEnabled()).catch(() => false).then(on => { signInOpen = on; if (on) { watching = undefined; return watchSignIn(); } showPromoGate(); });
    return checking;
  }
  watching ||= import('./auth.js').then(m => new Promise((known, failed) => m.onUser(user => { known();
    const id = user?.uid || '', owner = load(OWNER, '');
    if (id) { if (owner && owner !== id) save('codes', []); save(OWNER, id); } // someone else signed in on this browser
    else if (owner) { save('codes', []); save(OWNER, ''); } // signed out: the coupon goes with the account
    const changed = who.userId !== id;
    who = { signedIn: Boolean(id), userId: id };
    if (changed) { renderBag(); document.dispatchEvent(new CustomEvent('saved', { detail: 'sign-in' })); }
  })).catch(failed)).catch(() => { watching = undefined; }); // resolves once Firebase has said who is here
  return watching;
}
// What codes and links do to these jerseys. Used by the bag and by a single order.
export function dealFor(items) {
  const deal = applyCoupons(coupons, codes(), items, Date.now(), who), from = attribution();
  return { ...deal, referral: from.referral, creator: deal.creator || from.creator };
}
export async function addCode(raw, items) {
  if (!signedInAs(who)) return SIGN_IN_TO_USE;
  const code = normaliseCode(raw);
  if (!code) return 'Enter a code.';
  if (codes().includes(code)) return code + ' is already on your bag.';
  let list;
  try { list = await loadCoupons(); } catch { return 'We couldn’t check that code. Try again.'; }
  const coupon = list.find(c => c.code === code), clash = coupon && stackError(coupon, list.filter(c => codes().includes(c.code)));
  const result = evaluateCoupon(coupon, items, Date.now(), who);
  if (!result.ok) return result.message;
  if (clash) return clash;
  save('codes', [...codes(), code]);
  return '';
}
// A code from a ?code= link waits on the bag until it can be used. Unknown or expired ones are ignored.
export async function addLinkCode(code) {
  const list = await loadCoupons().catch(() => []), coupon = list.find(c => c.code === code);
  if (!coupon || codes().includes(code) || stackError(coupon, list.filter(c => codes().includes(c.code)))) return;
  if (coupon.expiresAt && evaluateCoupon(coupon, []).message.endsWith('expired.')) return;
  save('codes', [...codes(), code]);
}

/* Recording a WhatsApp enquiry in EXEQRA. The browser only talks to our own /api/whatsapp-enquiry, which holds the EXEQRA token.
   It never waits for, or depends on, the answer: WhatsApp opens exactly as before, and any failure here is ignored. */
const enquiryEndpoint = () => {
  let base = '';
  try { base = JSON.parse(document.getElementById('auth')?.textContent || 'null')?.apiBaseUrl || ''; } catch {}
  return base ? base.replace(/\/+$/, '') + '/api/whatsapp-enquiry' : '/api/whatsapp-enquiry';
};
// EXEQRA's ids when the live catalogue has loaded; otherwise the same ids EXEQRA uses, built from the jersey's number (1 -> R99-P001, R99-P001-M, R99-1-M).
export function enquiryItem(product, size, quantity) {
  const product_id = product.productId || 'R99-P' + String(product.id).padStart(3, '0'), v = product.variantsBySize?.[size] || {}, unit_price = priceOf(product, size);
  return { product_id, variant_id: v.variantId || product_id + '-' + size, product_name: product.name, sku: v.sku || 'R99-' + product.id + '-' + size, size, color: v.color || product.color || '', quantity, unit_price, line_total: unit_price * quantity };
}
// Signed in, the shopper's Firebase ID token goes with the enquiry, so the server can save their verified firebase_uid on the order.
async function signInHeader() {
  if (!authTag) return {};
  try {
    await Promise.race([watchSignIn(), new Promise(r => setTimeout(r, 4000))]); // give Firebase a moment to say who is here
    const auth = await import('./auth.js');
    if (!(await auth.authEnabled())) return {};
    const user = await auth.currentUser();
    return user ? { Authorization: 'Bearer ' + await user.getIdToken() } : {};
  } catch { return {}; }
}
const dealNotes = deal => deal ? [deal.codes?.length && 'Coupon: ' + deal.codes.join(', '), deal.referral && 'Referral Code: ' + deal.referral, deal.creator && 'Creator Code: ' + deal.creator].filter(Boolean).join('; ') : '';
export function recordWhatsAppEnquiry({ items, deal, customer_name = '', customer_phone = '', customer_email = '', pincode = '', whatsapp_message = '', notes }) {
  try {
    const body = JSON.stringify({
      customer_name, customer_phone, customer_email, pincode, currency: 'INR',
      subtotal: deal?.subtotal ?? items.reduce((s, i) => s + i.line_total, 0), discount_amount: deal?.discount || 0, shipping_amount: 0,
      ...(deal?.discount > 0 && deal.codes?.length && { coupon_code: deal.codes.join(',') }),
      whatsapp_message, notes: notes ?? dealNotes(deal), source_url: location.href.split('#')[0], items
    });
    const send = headers => fetch(enquiryEndpoint(), { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body, keepalive: true, credentials: 'omit' }).catch(() => {});
    signInHeader().then(send, () => send({}));
  } catch {}
}

/* Orders opened in WhatsApp, kept for the account page */
export const enquiries = () => loadList('enquiries').filter(e => e && e.at && Array.isArray(e.items));
export const noteEnquiry = (items, total) => save('enquiries', [{ at: Date.now(), total, items: items.map(({ id, size, quantity }) => ({ id, size, quantity })) }, ...enquiries()].slice(0, 10));

/* Lines with today's details. A jersey that has left the shop is dropped; a size that has sold out stays, marked, and isn't counted. */
export async function bagLines() {
  const { products, store } = await catalog();
  const lines = bag().map(l => ({ ...l, product: products.find(p => p.id === l.id) })).filter(l => l.product && [...store.sizes, ...(l.product.sizes || [])].includes(l.size));
  return { store, lines: lines.map(l => ({ ...l, gone: Boolean(l.product.soldOut || l.product.soldOutSizes?.includes(l.size) || (l.product.sizes && !l.product.sizes.includes(l.size))) })) };
}
export const exeqraId = p => p.productId || 'R99-P' + String(p.id).padStart(3, '0');
export const asItems = lines => lines.map(l => ({ id: l.id, productId: exeqraId(l.product), slug: l.product.slug || (l.product.path || '').split('/').at(-2) || '', name: l.product.name, category: l.product.category, price: priceOf(l.product, l.size), quantity: l.quantity }));

/* Google Analytics: bag changes and coupons */
const lineItem = l => ({ product: l.product, size: l.size, quantity: l.quantity, price: priceOf(l.product, l.size) });
function trackLineChange(was, removed) {
  if (!was?.product) return;
  const before = was.quantity, after = removed ? 0 : bag().find(l => keyOf(l) === keyOf(was))?.quantity || 0;
  if (after > before) analytics.addToCart(was.product, was.size, after - before, priceOf(was.product, was.size));
  else if (after < before) analytics.removeFromCart(was.product, was.size, before - after, priceOf(was.product, was.size));
}
// A coupon counts as applied only when the bag's deal actually uses it.
function trackCoupon(code) {
  const deal = current?.deal, used = deal?.results?.find(r => r.code === code && r.ok);
  if (used) analytics.applyCoupon(code, { discount: used.discount ?? deal.discount, value: deal.total });
}

/* Panel */
const panel = $('#cart'), list = $('[data-bag-lines]'), foot = $('[data-bag-foot]'), extras = $('[data-bag-extras]'), order = $('[data-bag-order]'), promo = $('[data-promo]'), later = $('[data-later]');
let current = null; // what the panel shows now
const announce = text => { $('[data-bag-status]').textContent = text; };

const lineHTML = l => '<li class="line' + (l.gone ? ' is-gone' : '') + '" data-line="' + esc(keyOf(l)) + '"><a class="line-photo" href="' + root + l.product.path + '" tabindex="-1" aria-hidden="true">' + photoHTML(l.product, '96px') + '</a><div class="line-text"><h3><a href="' + root + l.product.path + '">' + esc(l.product.name) + '</a></h3>' + (l.product.version ? '<p class="card-version">' + esc(l.product.version) + '</p>' : '') +
  '<p class="line-size">Size ' + esc(l.size) + (l.gone ? '' : l.quantity > 1 ? ', ' + money(priceOf(l.product, l.size)) + ' each' : '') + '</p>' + (l.gone ? '<p class="error">Sold out. This isn’t in your total.</p>' : '') +
  '<div class="line-row">' + (l.gone ? '' : '<div class="qty"><button type="button" data-bag-step="-1" aria-label="Remove one ' + esc(l.product.name) + '"' + (l.quantity <= 1 ? ' disabled' : '') + '>−</button><span aria-hidden="true">' + l.quantity + '</span><button type="button" data-bag-step="1" aria-label="Add one ' + esc(l.product.name) + '"' + (l.quantity >= MAX_QUANTITY ? ' disabled' : '') + '>+</button></div>') +
  '<button type="button" class="link quiet" data-bag-remove>Remove<span class="sr"> ' + esc(l.product.name) + ', size ' + esc(l.size) + '</span></button>' + (l.gone ? '' : '<p class="line-price">' + money(priceOf(l.product, l.size) * l.quantity) + '</p>') + '</div></div></li>';

export async function renderBag() {
  const status = $('[data-bag-error]');
  status.textContent = '';
  if (!bag().length) return show({ lines: [], store: null });
  try {
    await watchSignIn();
    if (codes().length) await loadCoupons().catch(() => {});
    show(await bagLines());
  } catch {
    list.innerHTML = '';
    foot.hidden = extras.hidden = true;
    status.textContent = 'Your bag couldn’t load. It’s still saved. Check your connection and open it again.';
  }
}
function show({ lines, store }) {
  const live = lines.filter(l => !l.gone), deal = dealFor(asItems(live)), n = live.reduce((s, l) => s + l.quantity, 0);
  current = { lines: live, store, deal };
  list.innerHTML = lines.map(lineHTML).join('');
  $('[data-bag-count]').textContent = n || '';
  $('[data-bag-empty]').hidden = lines.length > 0;
  extras.hidden = !lines.length;
  foot.hidden = !live.length;
  if (!live.length) return;

  $('[data-codes]').innerHTML = deal.results.map(r => '<li class="code' + (r.ok ? '' : ' is-off') + '"><div><strong>' + esc(r.code) + '</strong><span>' + esc(r.ok ? [r.discount ? money(r.discount) + ' off.' : 'Creator code added.', r.note].filter(Boolean).join(' ') : r.message) + '</span></div><button type="button" class="link quiet" data-code-remove="' + esc(r.code) + '">Remove<span class="sr"> ' + esc(r.code) + '</span></button></li>').join('');
  const from = attribution();
  $('[data-from]').innerHTML = [['referral', 'Referral code', from.referral], ['creator', 'Creator code', from.creator]].filter(x => x[2]).map(([key, label, code]) => '<button type="button" class="from" data-forget="' + key + '" aria-label="Remove ' + label.toLowerCase() + ' ' + esc(code) + '">' + label + ' <strong>' + esc(code) + '</strong></button>').join('');
  if (deal.results.length) $('[data-promo-box]').open = true;
  showPromoGate();

  $('[data-sum=subtotal]').textContent = money(deal.subtotal);
  $('[data-sum-row=savings]').hidden = !deal.discount;
  $('[data-sum=savings]').textContent = '−' + money(deal.discount);
  $('[data-sum=total]').textContent = money(deal.total);
  order.href = waLink(store.whatsappNumber, bagMessage({ lines: live, deal }));
  setLater();
}
// Signed out, the promo box asks for sign-in instead of offering the code field.
const gate = $('[data-promo-gate]');
function showPromoGate() {
  if (!gate) return;
  const open = signedInAs(who);
  gate.hidden = open;
  promo.hidden = !open;
  if (couponsRow) couponsRow.hidden = !open; // "View coupons" is only for signed-in shoppers
  if (!open && couponsDialog?.open) couponsDialog.close();
  if (open) return;
  const saved = codes();
  $('[data-promo-gate-text]', gate).textContent = (signInOpen ? 'Sign in to apply coupon codes.' : 'Sign in to apply coupon codes. Accounts aren’t open yet, so codes can’t be used for now.') +
    (saved.length ? ' ' + saved.join(', ') + ' will be here when you sign in.' : '');
  const link = $('[data-promo-sign-in]', gate), here = location.pathname.slice(new URL(root || './', location.href).pathname.length).replace(/index\.html$/, '');
  link.href = root + 'account/' + (signInOpen && /^(?:[a-z0-9-]+\/)*$/.test(here) && !here.startsWith('account/') ? '?back=' + encodeURIComponent(here) : '');
}
function setLater() {
  const contact = later.elements.contact.value.trim();
  $('[data-later-send]').href = waLink(current.store.whatsappNumber, bagMessage({ lines: current.lines, deal: current.deal, contact, reminder: true }));
}

panel.addEventListener('click', e => {
  const row = e.target.closest('[data-line]'), step = e.target.closest('[data-bag-step]'), remove = e.target.closest('[data-bag-remove]'), code = e.target.closest('[data-code-remove]'), from = e.target.closest('[data-forget]');
  if (step || remove) {
    const key = row.dataset.line, at = $$('[data-line]', list).indexOf(row);
    const was = (current?.lines || []).find(l => keyOf(l) === key);
    save('bag', remove ? bag().filter(l => keyOf(l) !== key) : bag().map(l => keyOf(l) === key ? { ...l, quantity: Math.min(MAX_QUANTITY, Math.max(1, l.quantity + Number(step.dataset.bagStep))) } : l));
    trackLineChange(was, remove);
    renderBag().then(() => {
      const rows = $$('[data-line]', list), now = remove ? rows[at] || rows.at(-1) : rows[at];
      ((step && ($('[data-bag-step="' + step.dataset.bagStep + '"]:not(:disabled)', now) || $('[data-bag-step]:not(:disabled)', now))) || (now && $('[data-bag-remove]', now)) || $('[data-close]', panel)).focus();
      announce(current?.lines.length ? 'Bag updated. Total ' + money(current.deal.total) : 'Your bag is empty.');
    });
  }
  if (code) { save('codes', codes().filter(c => c !== code.dataset.codeRemove)); renderBag().then(() => { promo.elements.code.focus(); announce('Code removed.'); }); }
  if (from) { forget(from.dataset.forget); renderBag().then(() => { $('summary', panel).focus(); announce('Code removed.'); }); }
  if (e.target.closest('[data-bag-clear]')) { analytics.cartChange('remove_from_cart', (current?.lines || []).map(lineItem)); save('bag', []); save('codes', []); renderBag().then(() => $('[data-close]', panel).focus()); }
});
promo.addEventListener('submit', async e => {
  e.preventDefault();
  if (!signedInAs(who)) { showPromoGate(); return; }
  const button = $('button', promo), field = promo.elements.code;
  button.disabled = true;
  const problem = await addCode(field.value, asItems(current.lines));
  button.disabled = false;
  setError(promo, 'code', problem);
  if (problem) return field.focus();
  const applied = normaliseCode(field.value);
  field.value = '';
  await renderBag();
  trackCoupon(applied);
  $('[data-codes]').scrollIntoView({ block: 'nearest' });
  announce('Code added. Total ' + money(current.deal.total));
});
promo.addEventListener('input', () => setError(promo, 'code', ''));
later.addEventListener('submit', e => { e.preventDefault(); $('[data-later-send]').click(); });
later.addEventListener('input', () => { setError(later, 'contact', ''); setLater(); });
$('[data-later-send]').addEventListener('click', e => {
  const problem = contactError(later.elements.contact.value.trim());
  setError(later, 'contact', problem);
  if (problem) { e.preventDefault(); later.elements.contact.focus(); }
});
order.addEventListener('click', () => {
  noteEnquiry(current.lines, current.deal.total);
  if (current?.lines.length) analytics.checkoutEnquiry({ lines: current.lines.map(lineItem), deal: current.deal, source: 'bag' });
  $('[data-bag-sent]').hidden = false;
  if (!current?.lines.length) return;
  const contact = later.elements.contact.value.trim(), email = contact.includes('@');
  recordWhatsAppEnquiry({ items: current.lines.map(l => enquiryItem(l.product, l.size, l.quantity)), deal: current.deal, customer_email: email ? contact : '', customer_phone: contact && !email ? contact : '', whatsapp_message: decodeURIComponent(new URL(order.href).searchParams.get('text') || '') });
});
/* Available coupons: a signed-in shopper can open the live public list from the bag and apply one in a tap. */
const couponsDialog = $('#coupons'), couponsRow = $('[data-coupons-row]');
const dayLabel = v => { const t = moment(v, true); return Number.isNaN(t) ? '' : new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }); };
function headline(c) {
  if (c.type === 'percent') return c.value + '% off' + (c.maxDiscount ? ' up to ' + money(c.maxDiscount) : '');
  return money(c.value) + ' off';
}
// Names of the jerseys a product-restricted (matchday) coupon covers, from the live catalogue when it has loaded.
let couponNames = new Map();
async function loadCouponNames() {
  try {
    const { products } = await catalog();
    couponNames = new Map(products.flatMap(p => [[exeqraId(p).toUpperCase(), p.name], [String(p.id), p.name], [String(p.slug || '').toUpperCase(), p.name]]));
  } catch { couponNames = new Map(); }
}
const eligibleNames = c => [...new Set((c.productIds || []).map(id => couponNames.get(String(id).toUpperCase())).filter(Boolean))];
function couponCard(c, items) {
  const applied = codes().includes(c.code) && Boolean(current?.deal.codes.includes(c.code));
  const r = evaluateCoupon(c, items, Date.now(), who);
  const names = c.productIds?.length ? eligibleNames(c) : [];
  const terms = [c.matchday ? (c.value && c.type === 'percent' ? c.value + '% Matchday offer' : 'Matchday offer') : '', c.description, c.productIds?.length ? (names.length ? 'Only on ' + names.join(', ') : 'Only on this match’s jerseys') : '', c.minCartValue ? 'Minimum order ' + money(c.minCartValue) : '', c.expiresAt && dayLabel(c.expiresAt) ? 'Valid till ' + dayLabel(c.expiresAt) : ''].filter(Boolean);
  const action = applied ? '<span class="coupon-applied">Applied</span>'
    : r.ok ? '<button type="button" class="btn coupon-apply" data-coupon-apply="' + esc(c.code) + '">Apply<span class="sr"> ' + esc(c.code) + '</span></button>'
    : '<span class="coupon-note">' + esc(r.message) + '</span>';
  return '<li class="coupon-card' + (c.matchday ? ' is-matchday' : '') + (applied ? ' is-applied' : r.ok ? '' : ' is-off') + '" data-coupon="' + esc(c.code) + '"><div class="coupon-top"><span class="coupon-code">' + esc(c.code) + '</span><strong class="coupon-off">' + esc(headline(c)) + '</strong></div>' +
    (terms.length ? '<p class="coupon-terms">' + terms.map(esc).join(' · ') + '</p>' : '') + '<div class="coupon-do">' + action + '</div></li>';
}
function couponsState(html) {
  const box = $('[data-coupons-state]', couponsDialog);
  box.innerHTML = html; box.hidden = !html;
}
async function showCoupons() {
  if (!couponsDialog || !signedInAs(who)) return;
  const listEl = $('[data-coupon-list]', couponsDialog), status = $('[data-coupons-status]', couponsDialog);
  listEl.innerHTML = ''; couponsState('');
  status.textContent = 'Loading coupons…';
  couponsDialog.setAttribute('aria-busy', 'true');
  try {
    const [all] = await Promise.all([loadCoupons({ fresh: true }), loadCouponNames()]);
    if (!signedInAs(who)) { couponsDialog.close(); return; }
    const now = Date.now();
    // Upcoming (not yet started) and expired coupons, matchday ones included, are never listed.
    const live = all.filter(c => listableCoupon(c) && !(c.startsAt && now < moment(c.startsAt)) && !(c.expiresAt && now > moment(c.expiresAt, true)))
      .sort((a, b) => Number(Boolean(b.matchday)) - Number(Boolean(a.matchday)));
    const items = asItems(current?.lines || []);
    status.textContent = '';
    if (!live.length) couponsState('<p class="coupons-state-title">No public coupons right now</p><p>No public coupons are live right now — if you have a code, enter it above.</p>');
    else listEl.innerHTML = live.map(c => couponCard(c, items)).join('');
  } catch {
    status.textContent = '';
    couponsState('<p class="coupons-state-title">Coupons couldn’t load</p><p>Check your connection and try again. You can still enter a code above.</p><button type="button" class="btn btn-line" data-coupons-retry>Retry</button>');
  } finally { couponsDialog.removeAttribute('aria-busy'); }
}
$('[data-coupons-open]')?.addEventListener('click', async () => {
  await watchSignIn();
  if (!signedInAs(who) || !couponsDialog) return showPromoGate();
  openDialog(couponsDialog);
  showCoupons();
});
couponsDialog?.addEventListener('click', async e => {
  if (e.target.closest('[data-coupons-retry]')) return showCoupons();
  const b = e.target.closest('[data-coupon-apply]');
  if (!b) return;
  if (!signedInAs(who)) { couponsDialog.close(); return showPromoGate(); }
  b.disabled = true;
  const code = b.dataset.couponApply;
  // One coupon at a time: a new one replaces the code already on the bag.
  const before = codes();
  save('codes', []);
  const problem = await addCode(code, asItems(current?.lines || []));
  if (problem) { save('codes', before); b.disabled = false; $('[data-coupons-status]', couponsDialog).textContent = problem; return; }
  await renderBag();
  trackCoupon(code);
  couponsDialog.close();
  $('[data-promo-box]').open = true;
  ($('[data-code-remove="' + CSS.escape(code) + '"]') || promo.elements.code).focus();
  announce(code + ' applied. Total ' + money(current.deal.total));
});
couponsDialog?.addEventListener('close', () => { if (panel.open) $('[data-coupons-open]')?.focus(); });

panel.addEventListener('close', () => { $('[data-bag-sent]').hidden = true; if (couponsDialog?.open) couponsDialog.close(); });
document.addEventListener('saved', () => { syncBag(); });
addEventListener('storage', () => { if (panel.open) renderBag(); });

// A saved code may belong to a single order on this page, so find out who is signed in straight away.
if (codes().length || $('[data-member]')) watchSignIn();
