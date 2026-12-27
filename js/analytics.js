// Google Analytics 4 events for the shop. The Google tag itself is added to every page by tools/build.mjs when data/store.json has analytics.ga4MeasurementId.
// Everything here is a safe no-op when the tag isn't on the page or an ad blocker stopped it, and nothing here can break the shop: every call is wrapped.
// Opening WhatsApp is an enquiry, not a paid order, so this never sends a "purchase" event.

const CURRENCY = 'INR';

// Sends one event. Returns true when it was handed to Google's tag.
export function track(name, params = {}) {
  try {
    if (typeof window.gtag !== 'function') return false;
    window.gtag('event', name, params);
    return true;
  } catch { return false; }
}

const idOf = p => String(p?.productId || (p?.id != null ? 'R99-P' + String(p.id).padStart(3, '0') : '')).toUpperCase();
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const round = v => Math.round(num(v) * 100) / 100;

// One GA4 item from a jersey (and optionally its size, quantity and unit price).
export function item(product, { size, quantity, price } = {}) {
  const unit = price ?? product?.price;
  return {
    item_id: idOf(product),
    item_name: product?.name || '',
    ...(product?.category && { item_category: product.category }),
    ...(size && { item_variant: size }),
    ...(unit != null && { price: round(unit) }),
    ...(quantity != null && { quantity: num(quantity) })
  };
}
const sum = items => round(items.reduce((s, i) => s + num(i.price) * (i.quantity ?? 1), 0));

/* Matchday attribution: a jersey opened from Matchday Specials leaves { campaign: <slug>, team, path } in sessionStorage (js/attribution.js). */
function matchdayLink() {
  try {
    const link = JSON.parse(sessionStorage.getItem('r99-matchday') || 'null');
    return link && link.campaign && link.path === location.pathname ? link : null;
  } catch { return null; }
}
let campaignsPromise;
function campaigns() { // the live campaign list, asked for at most once per page, only when a Matchday link needs a title
  campaignsPromise ||= (async () => {
    let base = '';
    try { base = (JSON.parse(document.getElementById('auth')?.textContent || 'null')?.apiBaseUrl || '').replace(/\/+$/, ''); } catch {}
    const r = await fetch(base + '/api/matchday', { credentials: 'omit', signal: AbortSignal.timeout(8000) });
    if (!r.ok) return [];
    const d = await r.json();
    return [...(d.active || []), ...(d.upcoming || []), ...(d.closed || [])];
  })().catch(() => []);
  return campaignsPromise;
}
// The Matchday campaign this jersey page was opened from, as GA4 promotion fields. Empty when the shopper didn't come from Matchday Specials.
export async function matchdayAttribution() {
  const link = matchdayLink();
  if (!link) return {};
  const c = (await campaigns()).find(x => String(x.slug).toLowerCase() === link.campaign);
  return { campaign: c?.campaign_id || link.campaign, promotion_id: c?.campaign_id || link.campaign, promotion_name: c?.match_title || link.campaign, ...(link.team && { creative_name: link.team }) };
}

/* Events */
export async function viewItem(product) {
  try {
    const promo = await matchdayAttribution();
    const it = { ...item(product), ...(promo.promotion_id && { promotion_id: promo.promotion_id, promotion_name: promo.promotion_name }) };
    track('view_item', { currency: CURRENCY, value: num(it.price), items: [it], ...(promo.campaign && { campaign: promo.campaign, promotion_name: promo.promotion_name }) });
  } catch {}
}
export function addToCart(product, size, quantity, price) {
  if (!(quantity > 0)) return;
  const it = item(product, { size, quantity, price });
  track('add_to_cart', { currency: CURRENCY, value: sum([it]), items: [it] });
}
export function removeFromCart(product, size, quantity, price) {
  if (!(quantity > 0)) return;
  const it = item(product, { size, quantity, price });
  track('remove_from_cart', { currency: CURRENCY, value: sum([it]), items: [it] });
}
// lines: [{ product, size, quantity, price }]
export function cartChange(kind, lines) {
  const items = lines.filter(l => l.quantity > 0).map(l => item(l.product, l));
  if (items.length) track(kind, { currency: CURRENCY, value: sum(items), items });
}
export function selectPromotion({ campaignId, matchTitle, team, product }) {
  track('select_promotion', { promotion_id: campaignId || '', promotion_name: matchTitle || '', ...(team && { creative_name: team }), ...(product && { items: [item(product)] }) });
}
export function matchdayCouponCopy(code, { campaignId, matchTitle } = {}) {
  track('matchday_coupon_copy', { coupon: code, ...(campaignId && { promotion_id: campaignId, campaign: campaignId }), ...(matchTitle && { promotion_name: matchTitle }) });
}
export function applyCoupon(code, { discount, value } = {}) {
  track('apply_coupon', { coupon: code, currency: CURRENCY, discount: round(discount), value: round(value) });
}
// The shopper opened the WhatsApp order enquiry. Not a purchase: the order is only agreed in the WhatsApp chat.
export async function checkoutEnquiry({ lines = [], deal = {}, source = '' } = {}) {
  try {
    const promo = source === 'product' ? await matchdayAttribution() : {};
    const items = lines.map(l => item(l.product, { size: l.size, quantity: l.quantity, price: l.price }));
    const coupon = (deal.codes || []).join(',');
    const params = { currency: CURRENCY, value: round(deal.total ?? sum(items)), ...(coupon && { coupon }), items, ...(promo.campaign && { campaign: promo.campaign, promotion_name: promo.promotion_name }), ...(source && { enquiry_source: source }) };
    track('begin_checkout', params);
    track('whatsapp_enquiry_start', params);
  } catch {}
}
export function search(term) {
  const q = String(term || '').trim();
  if (q) track('search', { search_term: q });
}

window.ReliczAnalytics = { track, item, viewItem, addToCart, removeFromCart, cartChange, selectPromotion, matchdayCouponCopy, applyCoupon, checkoutEnquiry, search, matchdayAttribution };
