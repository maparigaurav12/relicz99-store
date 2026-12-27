// Reads the live catalogue from EXEQRA's public views, the only source of jerseys, prices, stock, photos, categories and collections.
// Loaded only when data/store.json has an exeqra.baseUrl.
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
let down = false; // after a server or network failure, the rest of this page doesn't wait on EXEQRA again until a retry
function remembered(key) {
  if (!answers.has(key)) { try { const v = JSON.parse(sessionStorage.getItem(STORE + key)); if (v?.etag) answers.set(key, v); } catch {} }
  return answers.get(key);
}
export function queryPublicView(viewKey, body, { timeout = TIMEOUT, retry = false, signal } = {}) {
  const { baseUrl, viewToken } = getExeqraConfig() || {};
  if (!baseUrl) return Promise.reject(new ExeqraError('EXEQRA is not set up'));
  if (down && !retry) return Promise.reject(new ExeqraError('EXEQRA is not answering'));
  if (signal) return sendView(viewKey, body, { timeout, signal }); // a request the caller may cancel (live search) isn't shared with other callers
  const payload = JSON.stringify(body), key = viewKey + payload;
  if (waiting.has(key)) return waiting.get(key);
  const request = sendView(viewKey, body, { timeout, key }).finally(() => waiting.delete(key));
  waiting.set(key, request);
  return request;
}
async function sendView(viewKey, body, { timeout, key = viewKey + JSON.stringify(body), signal } = {}) {
  const { baseUrl, viewToken } = getExeqraConfig() || {};
  {
    const payload = JSON.stringify(body);
    const old = remembered(key), headers = { 'Content-Type': 'application/json' };
    if (viewToken) headers['x-exeqra-view-token'] = viewToken;
    if (old) headers['If-None-Match'] = old.etag;
    let res, json;
    try {
      const limit = AbortSignal.timeout(timeout);
      res = await fetch(baseUrl + '/api/public/views/' + encodeURIComponent(viewKey) + '/query', { method: 'POST', headers, body: payload, credentials: 'omit', signal: signal ? AbortSignal.any([signal, limit]) : limit });
      if (res.status === 304 && old) { down = false; return old.json; }
      if (res.ok) json = await res.json();
    } catch (e) {
      if (signal?.aborted) throw new ExeqraError('EXEQRA view ' + viewKey + ' request was cancelled'); // cancelled on purpose: EXEQRA isn't down
      down = true; throw new ExeqraError('EXEQRA view ' + viewKey + ' failed: ' + e.message);
    }
    if (!res.ok) { if (res.status >= 500) down = true; throw new ExeqraError('EXEQRA view ' + viewKey + ' failed (' + res.status + ')', res.status); }
    if (!Array.isArray(json?.records)) throw new ExeqraError('EXEQRA view ' + viewKey + ' sent an unexpected answer');
    down = false;
    const etag = res.headers.get('etag');
    if (etag) { const v = { etag, json }; answers.set(key, v); try { sessionStorage.setItem(STORE + key, JSON.stringify(v)); } catch {} }
    return json;
  }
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
const OWN_PHOTO = /^(?:https?:\/\/(?:www\.)?relicz99\.com)?\/?(assets\/products\/[A-Za-z0-9._-]+)$/i;
export function safeURL(value) { // only real web addresses reach the page
  if (value && typeof value === 'object') value = value.url; // EXEQRA image fields arrive as { url }
  if (typeof value !== 'string' || !value) return '';
  const own = OWN_PHOTO.exec(value);
  if (own) return (globalThis.document?.documentElement?.dataset.root ?? '') + own[1];
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value) && !value.startsWith('//')) { // a relative path is this site's own file
    const root = globalThis.document?.documentElement?.dataset.root ?? '';
    return value.startsWith('/') ? root + value.replace(/^\/+/, '') : root + value.replace(/^\.\//, '');
  }
  try { const u = new URL(value, globalThis.location?.href); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; }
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

/* The catalogue, built only from EXEQRA. Nothing here reads a local catalogue file. */
const slugOf = p => p.path.split('/').at(-2);
const titleCase = v => String(v || '').toLowerCase().split('_').filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
const plain = v => typeof v === 'string' ? v.trim() : '';
// The shop's own number for a jersey (bag, saved and recently viewed remember it). EXEQRA's R99-P007 is 7, the same number the pages were built with.
function localId(productId, slug) {
  const m = /^R99-P0*(\d+)$/i.exec(productId || '');
  if (m) return Number(m[1]);
  let h = 2166136261;
  for (const c of String(productId || slug)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return 1000000 + (h % 1000000000);
}
const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', 'XXXL'];
const sizeRank = s => { const i = SIZE_ORDER.indexOf(String(s).toUpperCase()); return i < 0 ? SIZE_ORDER.length : i; };

let storeConfig;
export function getStoreConfig() {
  if (storeConfig === undefined) { try { storeConfig = JSON.parse(document.getElementById('store').textContent); } catch { storeConfig = {}; } }
  return storeConfig;
}

// One EXEQRA product record, with its media, variants, categories and collections, as the jersey the shop draws.
export function catalogProduct(record, { categories = new Map(), collections = new Map(), store = getStoreConfig() } = {}) {
  const d = record.data, base = toProduct(record);
  if (!d.slug || !base.name || !(base.price > 0)) return null;
  const media = toMedia(record).filter(m => !m.video);
  const primary = media.find(m => m.primary) || media[0];
  const image = safeURL(d.primary_image_url) || primary?.src || '';
  const mapped = children(record, 'product_category_mappings').map(m => categories.get(m.data.category_id)).filter(Boolean);
  const category = mapped[0]?.name || plain(d.sport);
  const variants = children(record, 'product_variants').map(v => v.data).filter(v => v.size && v.is_active !== false).sort((a, b) => (number(a.display_order) ?? 1e6) - (number(b.display_order) ?? 1e6));
  const sizes = base.sizes ? [...base.sizes].sort((a, b) => sizeRank(a) - sizeRank(b) || variants.findIndex(v => String(v.size) === a) - variants.findIndex(v => String(v.size) === b)) : undefined;
  const memberships = children(record, 'product_collection_items').map(m => ({ slug: collections.get(m.data.collection_id)?.slug, id: m.data.collection_id, order: number(m.data.display_order) ?? 1e6 })).filter(m => m.slug);
  const version = d.jersey_version ? titleCase(d.jersey_version) : store.version || '';
  const team = plain(d.team_name), kit = plain(d.kit), colour = plain(d.color);
  const pages = store.pages;
  const p = {
    ...base,
    id: localId(d.product_id, d.slug),
    slug: d.slug,
    team, category, sport: plain(d.sport) || category, season: plain(d.season), kit, colour, color: colour || base.color,
    version,
    description: plain(d.description), shortDescription: plain(d.short_description), sku: plain(d.sku),
    path: 'jerseys/' + d.slug + '/',
    url: (store.siteUrl || '') + 'jerseys/' + d.slug + '/',
    image,
    media,
    hasPage: !Array.isArray(pages) || pages.includes(d.slug),
    categoryIds: children(record, 'product_category_mappings').map(m => m.data.category_id),
    collections: memberships,
    displayOrder: number(d.display_order) ?? 1e6,
    createdAt: record._createdAt || d._createdAt || '',
    flags: { featured: d.is_featured === true, bestSeller: d.is_best_seller === true, newArrival: d.is_new_arrival === true, trending: d.is_trending === true },
    live: true
  };
  if (sizes) p.sizes = sizes;
  p.terms = [d.search_keywords, p.name, team, p.category, p.season, kit, colour, version, (store.teamAliases?.[team] || []).join(' '), p.category === 'Football' && !kit ? 'home' : ''].map(x => String(x || '')).join(' ')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return p;
}

let catalogPromise;
const inOrderSort = (a, b) => (number(a.display_order) ?? 1e6) - (number(b.display_order) ?? 1e6);
async function buildCatalog() {
  const store = getStoreConfig();
  const all = (name, body) => everyPage(page => queryPublicView(view(name), { ...body, page, limit: PAGE }, { retry: true }));
  const [products, cats, cols] = await Promise.all([
    all('products', { include: {
      product_media: { select: ['media_url', 'thumbnail_url', 'alt_text', 'media_type', 'is_primary', 'display_order', 'is_active'], sort: byOrder, limit: 20 },
      product_variants: { select: ['variant_id', 'sku', 'size', 'color', 'selling_price', 'compare_at_price', 'available_quantity', 'stock_status', 'is_active', 'display_order'], sort: byOrder, limit: 20 },
      product_category_mappings: { select: ['category_id', 'is_primary', 'display_order'], limit: 10 },
      product_collection_items: { select: ['collection_id', 'display_order'], limit: 20 }
    }, sort: byOrder }),
    all('categories', { select: ['category_id', 'category_name', 'slug', 'description', 'category_image_url', 'display_order', 'parent_category_id'], sort: byOrder }),
    all('collections', { select: ['collection_id', 'collection_name', 'slug', 'description', 'banner_image_url', 'display_order'], sort: byOrder }).catch(() => [])
  ]);
  const categories = cats.map(r => r.data).filter(c => c.category_id && c.category_name).sort(inOrderSort).map(c => ({ id: c.category_id, name: c.category_name, slug: c.slug || '', label: c.category_name, description: c.description || '', image: safeURL(c.category_image_url), parent: c.parent_category_id || '' }));
  const collections = cols.map(r => r.data).filter(c => c.collection_id).sort(inOrderSort).map(c => ({ id: c.collection_id, name: c.collection_name || '', slug: c.slug || '', description: c.description || '', banner: safeURL(c.banner_image_url) }));
  const byCat = new Map(categories.map(c => [c.id, c])), byCol = new Map(collections.map(c => [c.id, c]));
  const list = products.filter(r => r.data.is_active !== false && !/INACTIVE|ARCHIVED|DRAFT/i.test(r.data.product_status || ''))
    .map(r => catalogProduct(r, { categories: byCat, collections: byCol, store })).filter(Boolean)
    .sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id);
  if (!list.length) throw new ExeqraError('EXEQRA sent no jerseys');
  const seen = new Set();
  for (const p of list) { while (seen.has(p.id)) p.id++; seen.add(p.id); }
  return {
    live: true, source: 'exeqra',
    store: { whatsappNumber: store.whatsappNumber, whatsappDisplay: store.whatsappDisplay, sizes: store.sizes || ['S', 'M', 'L', 'XL', 'XXL'], maxQuantity: store.maxQuantity || 10 },
    products: list, categories, collections, extra: []
  };
}
// The catalogue for this page. Rejects when EXEQRA can't be read, so callers show an honest error instead of old data.
export function loadCatalog() {
  catalogPromise ||= buildCatalog().catch(e => { catalogPromise = undefined; throw e; });
  return catalogPromise;
}
export function forgetCatalog() { catalogPromise = undefined; down = false; }

// Which jerseys on the site match a search or filter, asked of EXEQRA. Returns their slugs and any jersey the site has no page for.
export async function matching(filters) {
  const list = (await everyPage(page => queryFacetedProducts({ ...filters, page }))).map(toProduct);
  return { slugs: new Set(list.map(p => p.slug)), list };
}

/* Listing pages: at most 20 jerseys per request, paged with EXEQRA's page/limit, sorted and filtered by EXEQRA itself. */
export const LIST_LIMIT = 20;
export const LIST_SORTS = {
  '': [{ field: 'display_order', dir: 'asc' }],
  new: [{ field: '_createdAt', dir: 'desc' }, { field: 'display_order', dir: 'asc' }],
  low: [{ field: 'selling_price', dir: 'asc' }, { field: 'display_order', dir: 'asc' }],
  high: [{ field: 'selling_price', dir: 'desc' }, { field: 'display_order', dir: 'asc' }],
  az: [{ field: 'product_name', dir: 'asc' }, { field: 'display_order', dir: 'asc' }]
};
const LIST_INCLUDE = {
  product_media: { select: ['media_url', 'thumbnail_url', 'alt_text', 'media_type', 'is_primary', 'display_order', 'is_active'], sort: byOrder, limit: 20 },
  product_variants: { select: ['variant_id', 'sku', 'size', 'color', 'selling_price', 'compare_at_price', 'available_quantity', 'stock_status', 'is_active', 'display_order'], sort: byOrder, limit: 20 },
  product_category_mappings: { select: ['category_id', 'is_primary', 'display_order'], limit: 10 },
  product_collection_items: { select: ['collection_id', 'display_order'], limit: 20 }
};
const activeOnly = () => [{ field: 'is_active', op: 'eq', value: true }];
const pageOf = n => Math.max(1, Math.floor(Number(n) || 1));
const capOf = n => Math.min(LIST_LIMIT, Math.max(1, Math.floor(Number(n) || LIST_LIMIT)));
// A colour filter names one colour; EXEQRA stores "Blue and red" for two-colour shirts, so match the colour as a whole part.
const colourMatch = c => ({ or: [{ field: 'color', op: 'eq', value: String(c).trim() }, { field: 'color', op: 'starts_with', value: String(c).trim() + ' and ' }, { field: 'color', op: 'contains', value: ' and ' + String(c).trim() }] });
function kitMatch(kits) {
  const ors = kits.map(k => eq('kit', k));
  if (kits.includes('Home')) ors.push({ and: [{ field: 'kit', op: 'not_exists' }, eq('sport', 'Football')] }); // a football shirt with no kit named is a home shirt
  return ors.length === 1 ? ors[0] : { or: ors };
}
// The EXEQRA where clause for the filters on a listing page.
export function listingWhere({ sport, categoryId, teams = [], kits = [], seasons = [], colours = [], prices = [], sizes = [], collectionId, productIds } = {}) {
  const and = activeOnly();
  if (sport) and.push(eq('sport', sport));
  if (categoryId) and.push({ reverse: 'product_category_mappings', some: eq('category_id', categoryId) });
  if (collectionId) and.push({ reverse: 'product_collection_items', some: eq('collection_id', collectionId) });
  if (productIds) and.push({ field: 'product_id', op: 'in', value: productIds });
  if (teams.length) and.push({ field: 'team_name', op: 'in', value: teams });
  if (kits.length) and.push(kitMatch(kits));
  if (seasons.length) and.push({ field: 'season', op: 'in', value: seasons });
  if (colours.length) and.push(colours.length === 1 ? colourMatch(colours[0]) : { or: colours.map(colourMatch) });
  if (prices.length) and.push({ field: 'selling_price', op: 'in', value: prices.map(Number) });
  if (sizes.length) and.push({ reverse: 'product_variants', some: { and: [{ field: 'size', op: 'in', value: sizes }, { field: 'available_quantity', op: 'gt', value: 0 }, eq('is_active', true)] } });
  return { and };
}
const listContext = async () => {
  const [cats, cols] = await Promise.all([
    queryPublicView(view('categories'), { select: ['category_id', 'category_name', 'slug', 'description', 'category_image_url', 'display_order', 'parent_category_id'], sort: byOrder, limit: LIST_LIMIT }, { retry: true }),
    queryPublicView(view('collections'), { select: ['collection_id', 'collection_name', 'slug', 'description', 'banner_image_url', 'display_order'], sort: byOrder, limit: LIST_LIMIT }, { retry: true }).catch(() => ({ records: [] }))
  ]);
  const categories = cats.records.map(r => r.data).filter(c => c.category_id && c.category_name).sort(inOrderSort).map(c => ({ id: c.category_id, name: c.category_name, slug: c.slug || '', label: c.category_name, description: c.description || '', image: safeURL(c.category_image_url), parent: c.parent_category_id || '' }));
  const collections = cols.records.map(r => r.data).filter(c => c.collection_id).sort(inOrderSort).map(c => ({ id: c.collection_id, name: c.collection_name || '', slug: c.slug || '', description: c.description || '', banner: safeURL(c.banner_image_url) }));
  return { categories, collections, byCat: new Map(categories.map(c => [c.id, c])), byCol: new Map(collections.map(c => [c.id, c])) };
};
let contextPromise;
export function listingContext() { contextPromise ||= listContext().catch(e => { contextPromise = undefined; throw e; }); return contextPromise; }
const usable = r => r.data.is_active !== false && !/INACTIVE|ARCHIVED|DRAFT/i.test(r.data.product_status || '');
const toCatalog = (records, ctx) => records.filter(usable).map(r => catalogProduct(r, { categories: ctx.byCat, collections: ctx.byCol, store: getStoreConfig() })).filter(Boolean);

// One page (at most 20) of a listing, filtered and sorted by EXEQRA.
export async function queryListing({ filters = {}, q = '', sort = '', page = 1, limit = LIST_LIMIT } = {}, options) {
  const ctx = await listingContext();
  const res = await queryPublicView(view('products'), {
    q: q || undefined,
    where: listingWhere(filters),
    include: LIST_INCLUDE,
    sort: LIST_SORTS[sort] || LIST_SORTS[''],
    page: pageOf(page), limit: capOf(limit)
  }, options);
  return { products: toCatalog(res.records, ctx), total: res.total ?? res.records.length, page: res.page ?? pageOf(page), limit: res.limit ?? capOf(limit), received: res.records.length };
}

// Lightweight facet data (no photos) for the jerseys in scope, 20 records per request, so filter options cover every jersey and not just the first page.
export async function listingFacets({ sport } = {}) {
  const ctx = await listingContext();
  const records = [];
  let total = 0;
  for (let page = 1; page <= 50; page++) {
    const r = await queryPublicView(view('products'), {
      where: listingWhere({ sport }),
      select: ['product_id', 'product_name', 'slug', 'team_name', 'kit', 'season', 'color', 'selling_price', 'sport', 'jersey_version', 'display_order', 'primary_image_url'],
      include: { product_variants: { select: ['size', 'available_quantity', 'stock_status', 'is_active'], limit: 20 }, product_category_mappings: { select: ['category_id'], limit: 10 } },
      sort: byOrder, page, limit: LIST_LIMIT
    }, { retry: true });
    records.push(...r.records);
    total = r.total ?? records.length;
    if (r.records.length < LIST_LIMIT || records.length >= total) break;
  }
  return { products: toCatalog(records, ctx), total };
}
// How many jerseys EXEQRA lists for a sport (or all), asked with a one-record request.
export async function countListing(filters = {}) {
  const r = await queryPublicView(view('products'), { where: listingWhere(filters), select: ['product_id'], limit: 1 }, { retry: true });
  return r.total ?? r.records.length;
}

// One page of a curated collection, in the order set on the collection: the collection items give the page's product ids, then those jerseys are read.
export async function queryCollectionPage(slug, { page = 1, limit = LIST_LIMIT } = {}) {
  const ctx = await listingContext();
  const found = await queryPublicView(view('collections'), { where: eq('slug', slug), select: ['collection_id', 'collection_name', 'slug', 'description', 'banner_image_url', 'meta_title', 'meta_description'], limit: 1 }, { retry: true });
  const collection = found.records[0]?.data;
  if (!collection) return { notFound: true, collection: null, products: [], total: 0 };
  const size = capOf(limit);
  const items = await queryPublicView(view('collectionItems'), { where: eq('collection_id', collection.collection_id), select: ['product_id', 'display_order'], sort: byOrder, page: pageOf(page), limit: size }, { retry: true });
  const ids = items.records.map(r => r.data.product_id).filter(Boolean);
  let products = [];
  if (ids.length) {
    const res = await queryPublicView(view('products'), { where: listingWhere({ productIds: ids }), include: LIST_INCLUDE, limit: size }, { retry: true });
    const at = new Map(ids.map((id, i) => [id, i]));
    products = toCatalog(res.records, ctx).sort((a, b) => (at.get(a.productId) ?? 1e6) - (at.get(b.productId) ?? 1e6));
  }
  return { notFound: false, collection, products, total: items.total ?? ids.length, received: ids.length, page: pageOf(page), limit: size };
}
export async function collectionCount(collectionId) {
  const r = await queryPublicView(view('collectionItems'), { where: eq('collection_id', collectionId), select: ['product_id'], limit: 1 }, { retry: true });
  return r.total ?? r.records.length;
}
