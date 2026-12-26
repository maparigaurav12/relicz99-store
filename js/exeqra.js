// Reads the live catalogue from EXEQRA's public views. Loaded only when data/store.json has an exeqra.baseUrl.
// The settings come from the page the build made, never from the address bar, so a link can't point the shop at another server.
const TIMEOUT = 4000, MAX_PAGES = 5, PAGE = 50;

let config;
export function getExeqraConfig() {
  if (config === undefined) { try { config = JSON.parse(document.getElementById('exeqra').textContent); } catch { config = null; } }
  return config;
}
export const isExeqraEnabled = (c = getExeqraConfig()) => Boolean(c?.baseUrl);
// A view left empty in the settings (reviews, until that view is published) is never asked for.
const view = name => { const views = getExeqraConfig()?.views; return views && name in views ? views[name] || '' : name; };
export const hasView = name => Boolean(view(name));

/* One request. Answers are kept with their ETag, so asking again costs a 304 when nothing changed. */
export class ExeqraError extends Error { constructor(message, status = 0) { super(message); this.status = status; } }
const answers = new Map(), waiting = new Map(), STORE = 'relicz99-view:';
let down = false; // after a server or network failure, the rest of this page uses the built-in catalogue without waiting again
function remembered(key) {
  if (!answers.has(key)) { try { const v = JSON.parse(sessionStorage.getItem(STORE + key)); if (v?.etag) answers.set(key, v); } catch {} }
  return answers.get(key);
}
export function queryPublicView(viewKey, body, { timeout = TIMEOUT, retry = false } = {}) {
  const { baseUrl, viewToken } = getExeqraConfig() || {};
  if (!baseUrl) return Promise.reject(new ExeqraError('EXEQRA is not set up'));
  if (down && !retry) return Promise.reject(new ExeqraError('EXEQRA is not answering'));
  const payload = JSON.stringify(body), key = viewKey + payload;
  if (waiting.has(key)) return waiting.get(key);
  const request = (async () => {
    const old = remembered(key), headers = { 'Content-Type': 'application/json' };
    if (viewToken) headers['x-exeqra-view-token'] = viewToken;
    if (old) headers['If-None-Match'] = old.etag;
    let res, json;
    try {
      res = await fetch(baseUrl + '/api/public/views/' + encodeURIComponent(viewKey) + '/query', { method: 'POST', headers, body: payload, credentials: 'omit', signal: AbortSignal.timeout(timeout) });
      if (res.status === 304 && old) { down = false; return old.json; }
      if (res.ok) json = await res.json();
    } catch (e) { down = true; throw new ExeqraError('EXEQRA view ' + viewKey + ' failed: ' + e.message); }
    if (!res.ok) { if (res.status >= 500) down = true; throw new ExeqraError('EXEQRA view ' + viewKey + ' failed (' + res.status + ')', res.status); }
    if (!Array.isArray(json?.records)) throw new ExeqraError('EXEQRA view ' + viewKey + ' sent an unexpected answer');
    down = false;
    const etag = res.headers.get('etag');
    if (etag) { const v = { etag, json }; answers.set(key, v); try { sessionStorage.setItem(STORE + key, JSON.stringify(v)); } catch {} }
    return json;
  })().finally(() => waiting.delete(key));
  waiting.set(key, request);
  return request;
}
// Every page of an answer, up to a sensible limit.
async function everyPage(ask) {
  const records = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const r = await ask(page);
    records.push(...r.records);
    if (r.records.length < (r.limit || 1) || (r.total != null && records.length >= r.total)) break;
  }
  return records;
}

/* The five screens ------------------------------------------------------- */
const eq = (field, value) => ({ field, op: 'eq', value });
const byOrder = [{ field: 'display_order', dir: 'asc' }];
const SORTS = { price_asc: [{ field: 'selling_price', dir: 'asc' }], price_desc: [{ field: 'selling_price', dir: 'desc' }], newest: [{ field: '_createdAt', dir: 'desc' }], name: [{ field: 'product_name', dir: 'asc' }] };
const CARD_FIELDS = ['product_id', 'product_name', 'slug', 'selling_price', 'compare_at_price', 'primary_image_url', 'stock_status'];
const stockOf = { select: ['size', 'available_quantity', 'stock_status'], sort: byOrder, limit: 10 };

export function queryFacetedProducts({ q, categoryId, selectedSizes = [], sport, minPrice, maxPrice, sortBy, page = 1, limit = 24 } = {}, options) {
  const and = [];
  if (categoryId) and.push({ reverse: 'product_category_mappings', some: eq('category_id', categoryId) });
  if (selectedSizes.length) and.push({ reverse: 'product_variants', some: { and: [{ field: 'size', op: 'in', value: selectedSizes }, { field: 'available_quantity', op: 'gt', value: 0 }, eq('is_active', true)] } });
  if (sport) and.push(eq('sport', sport));
  if (minPrice != null) and.push({ field: 'selling_price', op: 'gte', value: minPrice });
  if (maxPrice != null) and.push({ field: 'selling_price', op: 'lte', value: maxPrice });
  return queryPublicView(view('products'), {
    q: q || undefined,
    where: and.length ? { and } : undefined,
    include: {
      product_media: { where: eq('is_active', true), select: ['media_url', 'alt_text', 'is_primary', 'display_order'], sort: byOrder, limit: 3 },
      product_variants: { ...stockOf, where: eq('is_active', true), select: ['variant_id', 'sku', 'size', 'color', 'selling_price', 'available_quantity', 'stock_status'] }
    },
    select: [...CARD_FIELDS, 'currency', 'sport', 'is_featured', 'is_best_seller', 'display_order'],
    sort: SORTS[sortBy] || [...byOrder, { field: '_createdAt', dir: 'desc' }],
    page, limit
  }, options);
}

export const RAILS = ['is_featured', 'is_best_seller', 'is_new_arrival', 'is_trending'];
export function queryMerchandisingRail(flag, limit = 12) {
  if (!RAILS.includes(flag)) return Promise.reject(new ExeqraError('Unknown rail ' + flag));
  return queryPublicView(view('products'), { where: eq(flag, true), select: CARD_FIELDS, sort: byOrder, limit, includeTotal: false });
}

export const queryNavCategories = () => queryPublicView(view('categories'), {
  where: { field: 'parent_category_id', op: 'not_exists' },
  select: ['category_id', 'category_name', 'slug', 'category_image_url', 'display_order'],
  sort: byOrder, limit: 50, includeTotal: false
});

// The view itself leaves out collections that are inactive, not started or finished, so no record means "not found".
export async function queryCuratedCollection(slug, { page = 1, limit = 24, ...options } = {}) {
  const found = await queryPublicView(view('collections'), { where: eq('slug', slug), select: ['collection_id', 'collection_name', 'slug', 'description', 'banner_image_url', 'meta_title', 'meta_description'], limit: 1 }, options);
  const collection = found.records[0]?.data;
  if (!collection) return { notFound: true, collection: null, records: [], total: 0 };
  const res = await queryPublicView(view('products'), {
    where: { reverse: 'product_collection_items', some: eq('collection_id', collection.collection_id) },
    include: { product_variants: stockOf }, select: CARD_FIELDS, sort: byOrder, page, limit
  }, options);
  return { notFound: false, collection, records: res.records, total: res.total ?? res.records.length, page: res.page ?? page, limit: res.limit ?? limit };
}
// All of a collection, in the order set on the collection itself when that's readable.
export async function wholeCollection(slug, options) {
  let head;
  const records = await everyPage(async page => { const r = await queryCuratedCollection(slug, { ...options, page }); head ||= r; return r; });
  if (head.notFound) return head;
  const order = await everyPage(page => queryPublicView(view('collectionItems'), { where: eq('collection_id', head.collection.collection_id), select: ['product_id', 'display_order'], sort: byOrder, page, limit: PAGE })).catch(() => []);
  const at = new Map(order.map((r, i) => [r.data.product_id, i])), place = r => at.get(r.data.product_id) ?? 1e6;
  return { ...head, records: at.size ? [...records].sort((a, b) => place(a) - place(b)) : records };
}

const REVIEWS = {
  select: ['review_id', 'reviewer_name', 'rating', 'fit_rating', 'quality_rating', 'review_title', 'review_text', 'purchased_size', 'verified_purchase', 'merchant_reply', 'replied_at', '_createdAt'],
  sort: [{ field: '_createdAt', dir: 'desc' }], limit: 10,
  include: { review_media: { select: ['media_url', 'media_type', 'thumbnail_url', 'caption', 'alt_text', 'display_order'], sort: byOrder, limit: 5 } }
};
export async function queryProductDetail(slug) {
  const r = await queryPublicView(view('products'), {
    where: eq('slug', slug),
    include: {
      product_variants: { select: ['variant_id', 'sku', 'size', 'color', 'selling_price', 'compare_at_price', 'available_quantity', 'stock_status', 'display_order'], sort: byOrder, limit: 20 },
      product_media: { select: ['media_url', 'media_type', 'thumbnail_url', 'alt_text', 'media_category', 'is_primary', 'display_order'], sort: byOrder, limit: 20 },
      ...(hasView('reviews') ? { product_reviews: REVIEWS } : {}), // asking for reviews before that view exists fails the whole product query
      product_category_mappings: { select: ['category_id'], limit: 10 }
    },
    limit: 1
  });
  return r.records[0] || null;
}
export const queryMoreReviews = (productId, page) => hasView('reviews') ? queryPublicView(view('reviews'), { where: eq('product_id', productId), ...REVIEWS, page }, { retry: true }) : Promise.resolve({ records: [] });

/* From EXEQRA records to the shapes the shop draws ------------------------- */
const number = v => v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v);
const children = (record, name) => record.include?.[name]?.records || [];
const isOut = s => /OUT|UNAVAILABLE|SOLD/i.test(s || ''), isLow = s => /LOW/i.test(s || '');
// The shop's own photos, as EXEQRA lists them (https://www.relicz99.com/assets/...). They are served from this site instead,
// so pages keep the built files (and their sizes) rather than loading the same photo again from the live domain.
const OWN_PHOTO = /^https?:\/\/(?:www\.)?relicz99\.com\/(assets\/products\/[A-Za-z0-9._-]+)$/i;
export function safeURL(value) { // only real web addresses reach the page
  if (value && typeof value === 'object') value = value.url; // EXEQRA image fields arrive as { url }
  if (typeof value !== 'string' || !value) return '';
  const own = OWN_PHOTO.exec(value);
  if (own) return (globalThis.document?.documentElement?.dataset.root ?? '') + own[1];
  try { const u = new URL(value, getExeqraConfig()?.baseUrl); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; }
}
const inOrder = (a, b) => (number(a.data.display_order) ?? 1e6) - (number(b.data.display_order) ?? 1e6);

export function toProduct(record) {
  const d = record.data, price = number(d.selling_price) > 0 ? number(d.selling_price) : undefined, compare = number(d.compare_at_price);
  const variants = children(record, 'product_variants').map(v => v.data).filter(v => v.size && v.is_active !== false);
  const out = v => { const n = number(v.available_quantity); return n !== undefined ? n <= 0 : isOut(v.stock_status); };
  const sizes = [...new Set(variants.map(v => String(v.size)))], sellable = s => variants.some(v => String(v.size) === s && !out(v));
  const soldOutSizes = sizes.filter(s => !sellable(s)), soldOut = sizes.length ? soldOutSizes.length === sizes.length : isOut(d.stock_status);
  const sizePrices = Object.fromEntries(variants.filter(v => number(v.selling_price) > 0 && number(v.selling_price) !== price).map(v => [String(v.size), number(v.selling_price)]));
  const lowSizes = soldOut ? [] : sizes.filter(s => sellable(s) && variants.some(v => String(v.size) === s && !out(v) && isLow(v.stock_status)));
  const image = safeURL(d.primary_image_url) || safeURL(children(record, 'product_media').sort(inOrder)[0]?.data.media_url);
  // EXEQRA's own ids for each size, so a WhatsApp enquiry can be recorded against the real product and variant.
  const id = v => typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
  const variantsBySize = {};
  for (const v of variants) { const size = String(v.size); if (!variantsBySize[size] || !variantsBySize[size].variantId) variantsBySize[size] = { variantId: id(v.variant_id), sku: id(v.sku), color: id(v.color) }; }
  return {
    slug: d.slug, productId: d.product_id, name: d.product_name, sport: d.sport, ...(id(d.color) ? { color: id(d.color) } : {}), ...(Object.keys(variantsBySize).length ? { variantsBySize } : {}), price, compareAtPrice: compare > price ? compare : undefined, image,
    ...(sizes.length ? { sizes, soldOut, soldOutSizes: soldOut || !soldOutSizes.length ? undefined : soldOutSizes, lowSizes: lowSizes.length ? lowSizes : undefined } : d.stock_status ? { soldOut, soldOutSizes: undefined, lowSizes: undefined } : {}),
    ...(Object.keys(sizePrices).length ? { sizePrices } : {}),
    ...(d.stock_status || sizes.length ? { stockStatus: soldOut ? 'out_of_stock' : isLow(d.stock_status) ? 'low_stock' : /^(IN_STOCK|AVAILABLE)$/i.test(d.stock_status || '') ? 'in_stock' : undefined } : {})
  };
}
// Live price and stock over the jersey the site was built with. Anything EXEQRA doesn't say keeps its built-in value; name, photos and address always do.
export function merge(p, live) {
  if (!live) return p;
  const { name, slug, image, price, compareAtPrice, ...rest } = live;
  return { ...p, ...rest, ...(price ? { price, compareAtPrice } : {}), live: true };
}
export const toMedia = record => children(record, 'product_media').sort(inOrder).map(({ data: d }) => ({ src: safeURL(d.media_url), thumb: safeURL(d.thumbnail_url), alt: d.alt_text || '', primary: d.is_primary === true, video: /VIDEO/i.test(d.media_type || '') })).filter(m => m.src);
const score = v => { const n = number(v); return n >= 1 && n <= 5 ? n : undefined; };
export const toReview = record => {
  const d = record.data;
  return {
    name: d.reviewer_name || '', rating: score(d.rating), fit: score(d.fit_rating), quality: score(d.quality_rating), title: d.review_title || '', text: d.review_text || '', size: d.purchased_size || '',
    verified: d.verified_purchase === true, reply: d.merchant_reply || '', repliedAt: d.replied_at || '', at: record._createdAt || d._createdAt || '',
    media: children(record, 'review_media').sort(inOrder).map(({ data: m }) => ({ src: safeURL(m.media_url), thumb: safeURL(m.thumbnail_url), alt: m.alt_text || m.caption || '', video: /VIDEO/i.test(m.media_type || '') })).filter(m => m.src)
  };
};
export const toReviews = record => { const r = record.include?.product_reviews, list = (r?.records || []).map(toReview).filter(x => x.rating); return { list, total: Math.max(number(r?.total) ?? 0, list.length) }; };

/* The built-in catalogue with live prices and stock on top. Never fails: without an answer, it's the catalogue as built. */
const slugOf = p => p.path.split('/').at(-2);
export async function overlay(data) {
  try {
    const live = (await everyPage(page => queryFacetedProducts({ page, limit: PAGE }))).map(toProduct), bySlug = new Map(live.map(p => [p.slug, p]));
    const products = data.products.map(p => merge(p, bySlug.get(slugOf(p)))), known = new Set(data.products.map(slugOf));
    return { ...data, live: true, products, extra: live.filter(p => p.slug && p.name && p.price && !known.has(p.slug)) };
  } catch { return data; }
}
// Which jerseys on the site match a search or filter, asked of EXEQRA. Returns their slugs and any jersey the site has no page for.
export async function matching(filters) {
  const list = (await everyPage(page => queryFacetedProducts({ ...filters, page }))).map(toProduct);
  return { slugs: new Set(list.map(p => p.slug)), list };
}
