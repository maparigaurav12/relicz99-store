import { storeConfig } from '@/lib/store-config';
import type { CatalogProduct, LiveProduct, ProductMedia } from '@/lib/types/product';

const TIMEOUT = 4000;
const MAX_PAGES = 5;
const PAGE = 50;
function absolutizeSitePath(path: string): string {
  const normalized = path.replace(/^\.\//, '').replace(/^\/+/, '');
  return normalized ? '/' + normalized : '/';
}

export type StoreCatalogConfig = {
  siteUrl: string;
  whatsappNumber: string;
  whatsappDisplay: string;
  sizes: string[];
  maxQuantity: number;
  version: string;
  teamAliases: Record<string, string[]>;
  pages?: string[];
};

export function getStoreConfig(): StoreCatalogConfig {
  const c = storeConfig;
  const base: StoreCatalogConfig = {
    siteUrl: c.siteUrl,
    whatsappNumber: c.whatsappNumber,
    whatsappDisplay: c.whatsappDisplay,
    sizes: c.sizes,
    maxQuantity: c.maxQuantity,
    version: c.version,
    teamAliases: c.teamAliases,
  };
  const withPages = c as typeof c & { pages?: string[] };
  if (Array.isArray(withPages.pages)) base.pages = withPages.pages;
  return base;
}

function getExeqraConfig() {
  return storeConfig.exeqra;
}

const view = (name: string) => {
  const views = getExeqraConfig()?.views;
  return views && name in views ? views[name as keyof typeof views] || '' : name;
};

const hasView = (name: string) => Boolean(view(name));

export class ExeqraError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

export type ExeqraViewRecord = {
  data: Record<string, unknown>;
  include?: Record<string, { records?: ExeqraViewRecord[]; total?: number }>;
  _createdAt?: string;
};

export type ExeqraQueryResult = {
  records: ExeqraViewRecord[];
  total?: number;
  page?: number;
  limit?: number;
};

type CachedAnswer = { etag: string; json: ExeqraQueryResult };

const answers = new Map<string, CachedAnswer>();
const waiting = new Map<string, Promise<ExeqraQueryResult>>();
const STORE_KEY = 'relicz99-view:';
let down = false;

function remembered(key: string): CachedAnswer | undefined {
  if (!answers.has(key)) {
    try {
      if (typeof sessionStorage !== 'undefined') {
        const v = JSON.parse(sessionStorage.getItem(STORE_KEY + key) || 'null') as CachedAnswer | null;
        if (v?.etag) answers.set(key, v);
      }
    } catch {
      /* ignore */
    }
  }
  return answers.get(key);
}

function combineSignals(a: AbortSignal, b: AbortSignal): AbortSignal {
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([a, b]);
  const ctrl = new AbortController();
  const abort = () => ctrl.abort();
  if (a.aborted || b.aborted) {
    abort();
    return ctrl.signal;
  }
  a.addEventListener('abort', abort);
  b.addEventListener('abort', abort);
  return ctrl.signal;
}

export function queryPublicView(
  viewKey: string,
  body: Record<string, unknown>,
  { timeout = TIMEOUT, retry = false, signal }: { timeout?: number; retry?: boolean; signal?: AbortSignal } = {},
): Promise<ExeqraQueryResult> {
  const { baseUrl } = getExeqraConfig() || {};
  if (!baseUrl) return Promise.reject(new ExeqraError('EXEQRA is not set up'));
  if (down && !retry) return Promise.reject(new ExeqraError('EXEQRA is not answering'));
  if (signal) return sendView(viewKey, body, { timeout, signal });
  const payload = JSON.stringify(body);
  const key = viewKey + payload;
  if (waiting.has(key)) return waiting.get(key)!;
  const request = sendView(viewKey, body, { timeout, key }).finally(() => waiting.delete(key));
  waiting.set(key, request);
  return request;
}

async function sendView(
  viewKey: string,
  body: Record<string, unknown>,
  { timeout, key = viewKey + JSON.stringify(body), signal }: { timeout: number; key?: string; signal?: AbortSignal },
): Promise<ExeqraQueryResult> {
  const { baseUrl, viewToken } = getExeqraConfig() || {};
  const payload = JSON.stringify(body);
  const old = remembered(key);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (viewToken) headers['x-exeqra-view-token'] = viewToken;
  if (old) headers['If-None-Match'] = old.etag;
  let res: Response | undefined;
  let json: ExeqraQueryResult | undefined;
  try {
    const limit = AbortSignal.timeout(timeout);
    res = await fetch(baseUrl + '/api/public/views/' + encodeURIComponent(viewKey) + '/query', {
      method: 'POST',
      headers,
      body: payload,
      credentials: 'omit',
      signal: signal ? combineSignals(signal, limit) : limit,
    });
    if (res.status === 304 && old) {
      down = false;
      return old.json;
    }
    if (res.ok) json = (await res.json()) as ExeqraQueryResult;
  } catch (e) {
    if (signal?.aborted) throw new ExeqraError('EXEQRA view ' + viewKey + ' request was cancelled');
    down = true;
    throw new ExeqraError('EXEQRA view ' + viewKey + ' failed: ' + (e as Error).message);
  }
  if (!res.ok) {
    if (res.status >= 500) down = true;
    throw new ExeqraError('EXEQRA view ' + viewKey + ' failed (' + res.status + ')', res.status);
  }
  if (!Array.isArray(json?.records)) throw new ExeqraError('EXEQRA view ' + viewKey + ' sent an unexpected answer');
  down = false;
  const etag = res.headers.get('etag');
  if (etag) {
    const v = { etag, json };
    answers.set(key, v);
    try {
      if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(STORE_KEY + key, JSON.stringify(v));
    } catch {
      /* ignore */
    }
  }
  return json;
}

async function everyPage(ask: (page: number) => Promise<ExeqraQueryResult>): Promise<ExeqraViewRecord[]> {
  const records: ExeqraViewRecord[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const r = await ask(page);
    records.push(...r.records);
    if (r.records.length < (r.limit || 1) || (r.total != null && records.length >= r.total)) break;
  }
  return records;
}

const eq = (field: string, value: unknown) => ({ field, op: 'eq' as const, value });
const byOrder = [{ field: 'display_order', dir: 'asc' as const }];
const CARD_FIELDS = ['product_id', 'product_name', 'slug', 'selling_price', 'compare_at_price', 'primary_image_url', 'stock_status'];
const stockOf = { select: ['size', 'available_quantity', 'stock_status'], sort: byOrder, limit: 10 };

const RAILS = ['is_featured', 'is_best_seller', 'is_new_arrival', 'is_trending'] as const;

export function queryMerchandisingRail(flag: string, limit = 12) {
  if (!RAILS.includes(flag as (typeof RAILS)[number])) return Promise.reject(new ExeqraError('Unknown rail ' + flag));
  return queryPublicView(view('products'), {
    where: eq(flag, true),
    select: CARD_FIELDS,
    sort: byOrder,
    limit,
    includeTotal: false,
  });
}

export const queryNavCategories = () =>
  queryPublicView(view('categories'), {
    where: { field: 'parent_category_id', op: 'not_exists' },
    select: ['category_id', 'category_name', 'slug', 'category_image_url', 'display_order'],
    sort: byOrder,
    limit: 50,
    includeTotal: false,
  });

export async function queryCuratedCollection(
  slug: string,
  { page = 1, limit = 24, ...options }: { page?: number; limit?: number; timeout?: number; retry?: boolean; signal?: AbortSignal } = {},
) {
  const found = await queryPublicView(
    view('collections'),
    {
      where: eq('slug', slug),
      select: ['collection_id', 'collection_name', 'slug', 'description', 'banner_image_url', 'meta_title', 'meta_description'],
      limit: 1,
    },
    options,
  );
  const collection = found.records[0]?.data;
  if (!collection) return { notFound: true as const, collection: null, records: [] as ExeqraViewRecord[], total: 0 };
  const res = await queryPublicView(
    view('products'),
    {
      where: { reverse: 'product_collection_items', some: eq('collection_id', collection.collection_id) },
      include: { product_variants: stockOf },
      select: CARD_FIELDS,
      sort: byOrder,
      page,
      limit,
    },
    options,
  );
  return {
    notFound: false as const,
    collection,
    records: res.records,
    total: res.total ?? res.records.length,
    page: res.page ?? page,
    limit: res.limit ?? limit,
  };
}

export async function wholeCollection(
  slug: string,
  options?: { timeout?: number; retry?: boolean; signal?: AbortSignal },
) {
  let head: Awaited<ReturnType<typeof queryCuratedCollection>> | undefined;
  const records = await everyPage(async (page) => {
    const r = await queryCuratedCollection(slug, { ...options, page });
    head ||= r;
    return { records: r.records, total: r.total, limit: r.limit, page: r.page };
  });
  if (!head || head.notFound) return head ?? { notFound: true as const, collection: null, records: [], total: 0 };
  const collectionId = head.collection!.collection_id;
  const order = await everyPage((page) =>
    queryPublicView(view('collectionItems'), {
      where: eq('collection_id', collectionId),
      select: ['product_id', 'display_order'],
      sort: byOrder,
      page,
      limit: PAGE,
    }),
  ).catch(() => [] as ExeqraViewRecord[]);
  const at = new Map(order.map((r, i) => [r.data.product_id, i]));
  const place = (r: ExeqraViewRecord) => (at.get(r.data.product_id) as number | undefined) ?? 1e6;
  return { ...head, records: at.size ? [...records].sort((a, b) => place(a) - place(b)) : records };
}

const REVIEWS = {
  select: [
    'review_id',
    'reviewer_name',
    'rating',
    'fit_rating',
    'quality_rating',
    'review_title',
    'review_text',
    'purchased_size',
    'verified_purchase',
    'merchant_reply',
    'replied_at',
    '_createdAt',
  ],
  sort: [{ field: '_createdAt', dir: 'desc' as const }],
  limit: 10,
  include: {
    review_media: {
      select: ['media_url', 'media_type', 'thumbnail_url', 'caption', 'alt_text', 'display_order'],
      sort: byOrder,
      limit: 5,
    },
  },
};

export async function queryProductDetail(slug: string) {
  const r = await queryPublicView(view('products'), {
    where: eq('slug', slug),
    include: {
      product_variants: {
        select: [
          'variant_id',
          'sku',
          'size',
          'color',
          'selling_price',
          'compare_at_price',
          'available_quantity',
          'stock_status',
          'display_order',
        ],
        sort: byOrder,
        limit: 20,
      },
      product_media: {
        select: ['media_url', 'media_type', 'thumbnail_url', 'alt_text', 'media_category', 'is_primary', 'display_order'],
        sort: byOrder,
        limit: 20,
      },
      ...(hasView('reviews') ? { product_reviews: REVIEWS } : {}),
      product_category_mappings: { select: ['category_id'], limit: 10 },
    },
    limit: 1,
  });
  return r.records[0] || null;
}

const number = (v: unknown) =>
  v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v);

const children = (record: ExeqraViewRecord, name: string) => record.include?.[name]?.records || [];

const isOut = (s: unknown) => /OUT|UNAVAILABLE|SOLD/i.test(String(s || ''));
const isLow = (s: unknown) => /LOW/i.test(String(s || ''));

const OWN_PHOTO = /^(?:https?:\/\/(?:www\.)?relicz99\.com)?\/?(assets\/products\/[A-Za-z0-9._-]+)$/i;

export function safeURL(value: unknown): string {
  if (value && typeof value === 'object' && 'url' in value) value = (value as { url: unknown }).url;
  if (typeof value !== 'string' || !value) return '';
  const own = OWN_PHOTO.exec(value);
  if (own) return absolutizeSitePath(own[1]);
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value) && !value.startsWith('//')) {
    return absolutizeSitePath(value);
  }
  try {
    const base = typeof location !== 'undefined' ? location.href : getStoreConfig().siteUrl;
    const u = new URL(value, base);
    return /^https?:$/.test(u.protocol) ? u.href : '';
  } catch {
    return '';
  }
}

const inOrder = (a: ExeqraViewRecord, b: ExeqraViewRecord) =>
  (number(a.data.display_order) ?? 1e6) - (number(b.data.display_order) ?? 1e6);

export function toProduct(record: ExeqraViewRecord): LiveProduct {
  const d = record.data;
  const price = (number(d.selling_price) ?? 0) > 0 ? number(d.selling_price) : undefined;
  const compare = number(d.compare_at_price);
  const variants = children(record, 'product_variants')
    .map((v) => v.data)
    .filter((v) => v.size && v.is_active !== false);
  const out = (v: Record<string, unknown>) => {
    const n = number(v.available_quantity);
    return n !== undefined ? n <= 0 : isOut(v.stock_status);
  };
  const sizes = [...new Set(variants.map((v) => String(v.size)))];
  const sellable = (s: string) => variants.some((v) => String(v.size) === s && !out(v));
  const soldOutSizes = sizes.filter((s) => !sellable(s));
  const soldOut = sizes.length ? soldOutSizes.length === sizes.length : isOut(d.stock_status);
  const sizePrices = Object.fromEntries(
    variants
      .filter((v) => (number(v.selling_price) ?? 0) > 0 && number(v.selling_price) !== price)
      .map((v) => [String(v.size), number(v.selling_price)!]),
  );
  const lowSizes = soldOut
    ? []
    : sizes.filter((s) => sellable(s) && variants.some((v) => String(v.size) === s && !out(v) && isLow(v.stock_status)));
  const image =
    safeURL(d.primary_image_url) || safeURL(children(record, 'product_media').sort(inOrder)[0]?.data.media_url);
  const id = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
  const variantsBySize: LiveProduct['variantsBySize'] = {};
  for (const v of variants) {
    const size = String(v.size);
    if (!variantsBySize[size] || !variantsBySize[size].variantId)
      variantsBySize[size] = { variantId: id(v.variant_id), sku: id(v.sku), color: id(v.color) };
  }
  return {
    slug: String(d.slug ?? ''),
    productId: d.product_id != null ? String(d.product_id) : undefined,
    name: String(d.product_name ?? ''),
    sport: d.sport != null ? String(d.sport) : undefined,
    ...(id(d.color) ? { color: id(d.color) } : {}),
    ...(Object.keys(variantsBySize).length ? { variantsBySize } : {}),
    price,
    compareAtPrice: compare != null && price != null && compare > price ? compare : undefined,
    image,
    ...(sizes.length
      ? {
          sizes,
          soldOut,
          soldOutSizes: soldOut || !soldOutSizes.length ? undefined : soldOutSizes,
          lowSizes: lowSizes.length ? lowSizes : undefined,
        }
      : d.stock_status
        ? { soldOut, soldOutSizes: undefined, lowSizes: undefined }
        : {}),
    ...(Object.keys(sizePrices).length ? { sizePrices } : {}),
    ...(d.stock_status || sizes.length
      ? {
          stockStatus: soldOut
            ? 'out_of_stock'
            : isLow(d.stock_status)
              ? 'low_stock'
              : /^(IN_STOCK|AVAILABLE)$/i.test(String(d.stock_status || ''))
                ? 'in_stock'
                : undefined,
        }
      : {}),
  };
}

export function merge<T extends Record<string, unknown>>(p: T, live: LiveProduct | null | undefined): T {
  if (!live) return p;
  const { name: _n, slug: _s, image: _i, price, compareAtPrice, ...rest } = live;
  return { ...p, ...rest, ...(price ? { price, compareAtPrice } : {}), live: true } as T;
}

const score = (v: unknown) => {
  const n = number(v);
  return n !== undefined && n >= 1 && n <= 5 ? n : undefined;
};

export type PublicReview = {
  name: string;
  rating: number;
  fit?: number;
  quality?: number;
  title: string;
  text: string;
  size: string;
  verified: boolean;
  reply: string;
  repliedAt: string;
  at: string;
  media: { src: string; thumb: string; alt: string; video: boolean }[];
};

export const toReview = (record: ExeqraViewRecord): PublicReview | null => {
  const d = record.data;
  const rating = score(d.rating);
  if (!rating) return null;
  return {
    name: String(d.reviewer_name || ''),
    rating,
    fit: score(d.fit_rating),
    quality: score(d.quality_rating),
    title: String(d.review_title || ''),
    text: String(d.review_text || ''),
    size: String(d.purchased_size || ''),
    verified: d.verified_purchase === true,
    reply: String(d.merchant_reply || ''),
    repliedAt: String(d.replied_at || ''),
    at: String(record._createdAt || d._createdAt || ''),
    media: children(record, 'review_media')
      .sort(inOrder)
      .map(({ data: m }) => ({
        src: safeURL(m.media_url),
        thumb: safeURL(m.thumbnail_url),
        alt: String(m.alt_text || m.caption || ''),
        video: /VIDEO/i.test(String(m.media_type || '')),
      }))
      .filter((m) => m.src),
  };
};

export const toReviews = (record: ExeqraViewRecord) => {
  const r = record.include?.product_reviews;
  const list = (r?.records || []).map(toReview).filter((x): x is PublicReview => Boolean(x));
  const total = Math.max(number(r?.total) ?? 0, list.length);
  return { list, total };
};

export const queryMoreReviews = (productId: string, page: number): Promise<ExeqraQueryResult> =>
  hasView('reviews')
    ? queryPublicView(
        view('reviews'),
        { where: eq('product_id', productId), ...REVIEWS, page },
        { retry: true },
      )
    : Promise.resolve({ records: [] as ExeqraViewRecord[] });

export const toMedia = (record: ExeqraViewRecord): ProductMedia[] =>
  children(record, 'product_media')
    .sort(inOrder)
    .map(({ data: d }) => ({
      src: safeURL(d.media_url),
      thumb: safeURL(d.thumbnail_url),
      alt: String(d.alt_text || ''),
      primary: d.is_primary === true,
      video: /VIDEO/i.test(String(d.media_type || '')),
    }))
    .filter((m) => m.src);

const titleCase = (v: unknown) =>
  String(v || '')
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
const plain = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

function localId(productId: unknown, slug: unknown): number {
  const m = /^R99-P0*(\d+)$/i.exec(String(productId || ''));
  if (m) return Number(m[1]);
  let h = 2166136261;
  for (const c of String(productId || slug)) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return 1000000 + (h % 1000000000);
}

const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', 'XXXL'];
const sizeRank = (s: string) => {
  const i = SIZE_ORDER.indexOf(String(s).toUpperCase());
  return i < 0 ? SIZE_ORDER.length : i;
};

type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  label: string;
  description: string;
  image: string;
  parent: string;
};

type CollectionRow = {
  id: string;
  name: string;
  slug: string;
  description: string;
  banner: string;
};

export function catalogProduct(
  record: ExeqraViewRecord,
  {
    categories = new Map<string, CategoryRow>(),
    collections = new Map<string, CollectionRow>(),
    store = getStoreConfig(),
  }: {
    categories?: Map<string, CategoryRow>;
    collections?: Map<string, CollectionRow>;
    store?: StoreCatalogConfig;
  } = {},
): CatalogProduct | null {
  const d = record.data;
  const base = toProduct(record);
  if (!d.slug || !base.name || !(base.price && base.price > 0)) return null;
  const media = toMedia(record).filter((m) => !m.video);
  const primary = media.find((m) => m.primary) || media[0];
  const image = safeURL(d.primary_image_url) || primary?.src || '';
  const mapped = children(record, 'product_category_mappings')
    .map((m) => categories.get(String(m.data.category_id)))
    .filter(Boolean) as CategoryRow[];
  const category = mapped[0]?.name || plain(d.sport);
  const variants = children(record, 'product_variants')
    .map((v) => v.data)
    .filter((v) => v.size && v.is_active !== false)
    .sort((a, b) => (number(a.display_order) ?? 1e6) - (number(b.display_order) ?? 1e6));
  const sizes = base.sizes
    ? [...base.sizes].sort(
        (a, b) =>
          sizeRank(a) - sizeRank(b) ||
          variants.findIndex((v) => String(v.size) === a) - variants.findIndex((v) => String(v.size) === b),
      )
    : undefined;
  const memberships = children(record, 'product_collection_items')
    .map((m) => ({
      slug: collections.get(String(m.data.collection_id))?.slug,
      id: String(m.data.collection_id),
      order: number(m.data.display_order) ?? 1e6,
    }))
    .filter((m): m is CatalogProduct['collections'][number] => Boolean(m.slug));
  const version = d.jersey_version ? titleCase(d.jersey_version) : store.version || '';
  const team = plain(d.team_name);
  const kit = plain(d.kit);
  const colour = plain(d.color);
  const pages = store.pages;
  const p: CatalogProduct = {
    ...base,
    id: localId(d.product_id, d.slug),
    slug: String(d.slug),
    team,
    category,
    sport: plain(d.sport) || category,
    season: plain(d.season),
    kit,
    colour,
    color: colour || base.color,
    version,
    description: plain(d.description),
    shortDescription: plain(d.short_description),
    sku: plain(d.sku),
    path: 'jerseys/' + d.slug + '/',
    url: (store.siteUrl || '') + 'jerseys/' + d.slug + '/',
    image,
    media,
    hasPage: !Array.isArray(pages) || pages.includes(String(d.slug)),
    categoryIds: children(record, 'product_category_mappings').map((m) => String(m.data.category_id)),
    collections: memberships,
    displayOrder: number(d.display_order) ?? 1e6,
    createdAt: String(record._createdAt || d._createdAt || ''),
    flags: {
      featured: d.is_featured === true,
      bestSeller: d.is_best_seller === true,
      newArrival: d.is_new_arrival === true,
      trending: d.is_trending === true,
    },
    live: true,
    name: base.name,
    terms: [
      d.search_keywords,
      base.name,
      team,
      category,
      plain(d.season),
      kit,
      colour,
      version,
      (store.teamAliases?.[team] || []).join(' '),
      category === 'Football' && !kit ? 'home' : '',
    ]
      .map((x) => String(x || ''))
      .join(' ')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim(),
  };
  if (sizes) p.sizes = sizes;
  return p;
}

export type LoadedCatalog = {
  live: true;
  source: 'exeqra';
  store: {
    whatsappNumber: string;
    whatsappDisplay: string;
    sizes: string[];
    maxQuantity: number;
  };
  products: CatalogProduct[];
  categories: CategoryRow[];
  collections: CollectionRow[];
  extra: unknown[];
};

let catalogPromise: Promise<LoadedCatalog> | undefined;

async function buildCatalog(): Promise<LoadedCatalog> {
  const store = getStoreConfig();
  const all = (name: string, body: Record<string, unknown>) =>
    everyPage((page) => queryPublicView(view(name), { ...body, page, limit: PAGE }, { retry: true }));
  const [products, cats, cols] = await Promise.all([
    all('products', {
      include: {
        product_media: {
          select: ['media_url', 'thumbnail_url', 'alt_text', 'media_type', 'is_primary', 'display_order', 'is_active'],
          sort: byOrder,
          limit: 20,
        },
        product_variants: {
          select: [
            'variant_id',
            'sku',
            'size',
            'color',
            'selling_price',
            'compare_at_price',
            'available_quantity',
            'stock_status',
            'is_active',
            'display_order',
          ],
          sort: byOrder,
          limit: 20,
        },
        product_category_mappings: { select: ['category_id', 'is_primary', 'display_order'], limit: 10 },
        product_collection_items: { select: ['collection_id', 'display_order'], limit: 20 },
      },
      sort: byOrder,
    }),
    all('categories', {
      select: ['category_id', 'category_name', 'slug', 'description', 'category_image_url', 'display_order', 'parent_category_id'],
      sort: byOrder,
    }),
    all('collections', {
      select: ['collection_id', 'collection_name', 'slug', 'description', 'banner_image_url', 'display_order'],
      sort: byOrder,
    }).catch(() => [] as ExeqraViewRecord[]),
  ]);
  const categories = cats
    .map((r) => r.data)
    .filter((c) => c.category_id && c.category_name)
    .sort((a, b) => (number(a.display_order) ?? 1e6) - (number(b.display_order) ?? 1e6))
    .map((c) => ({
      id: String(c.category_id),
      name: String(c.category_name),
      slug: String(c.slug || ''),
      label: String(c.category_name),
      description: String(c.description || ''),
      image: safeURL(c.category_image_url),
      parent: String(c.parent_category_id || ''),
    }));
  const collections = cols
    .map((r) => r.data)
    .filter((c) => c.collection_id)
    .sort((a, b) => (number(a.display_order) ?? 1e6) - (number(b.display_order) ?? 1e6))
    .map((c) => ({
      id: String(c.collection_id),
      name: String(c.collection_name || ''),
      slug: String(c.slug || ''),
      description: String(c.description || ''),
      banner: safeURL(c.banner_image_url),
    }));
  const byCat = new Map(categories.map((c) => [c.id, c]));
  const byCol = new Map(collections.map((c) => [c.id, c]));
  const list = products
    .filter((r) => r.data.is_active !== false && !/INACTIVE|ARCHIVED|DRAFT/i.test(String(r.data.product_status || '')))
    .map((r) => catalogProduct(r, { categories: byCat, collections: byCol, store }))
    .filter((p): p is CatalogProduct => Boolean(p))
    .sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id);
  if (!list.length) throw new ExeqraError('EXEQRA sent no jerseys');
  const seen = new Set<number>();
  for (const p of list) {
    while (seen.has(p.id)) p.id++;
    seen.add(p.id);
  }
  return {
    live: true,
    source: 'exeqra',
    store: {
      whatsappNumber: store.whatsappNumber,
      whatsappDisplay: store.whatsappDisplay,
      sizes: store.sizes || ['S', 'M', 'L', 'XL', 'XXL'],
      maxQuantity: store.maxQuantity || 10,
    },
    products: list,
    categories,
    collections,
    extra: [],
  };
}

export function loadCatalog() {
  catalogPromise ||= buildCatalog().catch((e) => {
    catalogPromise = undefined;
    throw e;
  });
  return catalogPromise;
}

export const LIST_LIMIT = 20;
export const LIST_SORTS: Record<string, { field: string; dir: string }[]> = {
  '': [{ field: 'display_order', dir: 'asc' }],
  new: [{ field: '_createdAt', dir: 'desc' }, { field: 'display_order', dir: 'asc' }],
  low: [{ field: 'selling_price', dir: 'asc' }, { field: 'display_order', dir: 'asc' }],
  high: [{ field: 'selling_price', dir: 'desc' }, { field: 'display_order', dir: 'asc' }],
  az: [{ field: 'product_name', dir: 'asc' }, { field: 'display_order', dir: 'asc' }],
};

const LIST_INCLUDE = {
  product_media: {
    select: ['media_url', 'thumbnail_url', 'alt_text', 'media_type', 'is_primary', 'display_order', 'is_active'],
    sort: byOrder,
    limit: 20,
  },
  product_variants: {
    select: [
      'variant_id',
      'sku',
      'size',
      'color',
      'selling_price',
      'compare_at_price',
      'available_quantity',
      'stock_status',
      'is_active',
      'display_order',
    ],
    sort: byOrder,
    limit: 20,
  },
  product_category_mappings: { select: ['category_id', 'is_primary', 'display_order'], limit: 10 },
  product_collection_items: { select: ['collection_id', 'display_order'], limit: 20 },
};

const activeOnly = () => [{ field: 'is_active', op: 'eq' as const, value: true }];

const pageOf = (n: unknown) => Math.max(1, Math.floor(Number(n) || 1));
const capOf = (n: unknown) => Math.min(LIST_LIMIT, Math.max(1, Math.floor(Number(n) || LIST_LIMIT)));

const colourMatch = (c: string) => ({
  or: [
    { field: 'color', op: 'eq' as const, value: String(c).trim() },
    { field: 'color', op: 'starts_with' as const, value: String(c).trim() + ' and ' },
    { field: 'color', op: 'contains' as const, value: ' and ' + String(c).trim() },
  ],
});

function kitMatch(kits: string[]) {
  const ors: Record<string, unknown>[] = kits.map((k) => eq('kit', k));
  if (kits.includes('Home')) ors.push({ and: [{ field: 'kit', op: 'not_exists' }, eq('sport', 'Football')] });
  return ors.length === 1 ? ors[0] : { or: ors };
}

export type ListingFilters = {
  sport?: string;
  categoryId?: string;
  teams?: string[];
  kits?: string[];
  seasons?: string[];
  colours?: string[];
  prices?: number[];
  sizes?: string[];
  collectionId?: string;
  productIds?: string[];
};

export function listingWhere({
  sport,
  categoryId,
  teams = [],
  kits = [],
  seasons = [],
  colours = [],
  prices = [],
  sizes = [],
  collectionId,
  productIds,
}: ListingFilters = {}) {
  const and: Record<string, unknown>[] = activeOnly();
  if (sport) and.push(eq('sport', sport));
  if (categoryId) and.push({ reverse: 'product_category_mappings', some: eq('category_id', categoryId) });
  if (collectionId) and.push({ reverse: 'product_collection_items', some: eq('collection_id', collectionId) });
  if (productIds) and.push({ field: 'product_id', op: 'in', value: productIds });
  if (teams.length) and.push({ field: 'team_name', op: 'in', value: teams });
  if (kits.length) and.push(kitMatch(kits));
  if (seasons.length) and.push({ field: 'season', op: 'in', value: seasons });
  if (colours.length) and.push(colours.length === 1 ? colourMatch(colours[0]) : { or: colours.map(colourMatch) });
  if (prices.length) and.push({ field: 'selling_price', op: 'in', value: prices.map(Number) });
  if (sizes.length)
    and.push({
      reverse: 'product_variants',
      some: {
        and: [{ field: 'size', op: 'in', value: sizes }, { field: 'available_quantity', op: 'gt', value: 0 }, eq('is_active', true)],
      },
    });
  return { and };
}

const listContext = async () => {
  const [cats, cols] = await Promise.all([
    queryPublicView(
      view('categories'),
      {
        select: ['category_id', 'category_name', 'slug', 'description', 'category_image_url', 'display_order', 'parent_category_id'],
        sort: byOrder,
        limit: LIST_LIMIT,
      },
      { retry: true },
    ),
    queryPublicView(
      view('collections'),
      {
        select: ['collection_id', 'collection_name', 'slug', 'description', 'banner_image_url', 'display_order'],
        sort: byOrder,
        limit: LIST_LIMIT,
      },
      { retry: true },
    ).catch(() => ({ records: [] as ExeqraViewRecord[] })),
  ]);
  const categories = cats.records
    .map((r) => r.data)
    .filter((c) => c.category_id && c.category_name)
    .sort((a, b) => (number(a.display_order) ?? 1e6) - (number(b.display_order) ?? 1e6))
    .map((c) => ({
      id: String(c.category_id),
      name: String(c.category_name),
      slug: String(c.slug || ''),
      label: String(c.category_name),
      description: String(c.description || ''),
      image: safeURL(c.category_image_url),
      parent: String(c.parent_category_id || ''),
    }));
  const collections = cols.records
    .map((r) => r.data)
    .filter((c) => c.collection_id)
    .sort((a, b) => (number(a.display_order) ?? 1e6) - (number(b.display_order) ?? 1e6))
    .map((c) => ({
      id: String(c.collection_id),
      name: String(c.collection_name || ''),
      slug: String(c.slug || ''),
      description: String(c.description || ''),
      banner: safeURL(c.banner_image_url),
    }));
  return { categories, collections, byCat: new Map(categories.map((c) => [c.id, c])), byCol: new Map(collections.map((c) => [c.id, c])) };
};

let contextPromise: ReturnType<typeof listContext> | undefined;

export function listingContext() {
  contextPromise ||= listContext().catch((e) => {
    contextPromise = undefined;
    throw e;
  });
  return contextPromise;
}

const usable = (r: ExeqraViewRecord) =>
  r.data.is_active !== false && !/INACTIVE|ARCHIVED|DRAFT/i.test(String(r.data.product_status || ''));

const toCatalog = (records: ExeqraViewRecord[], ctx: Awaited<ReturnType<typeof listContext>>) =>
  records.filter(usable).map((r) => catalogProduct(r, { categories: ctx.byCat, collections: ctx.byCol, store: getStoreConfig() })).filter((p): p is CatalogProduct => Boolean(p));

export async function queryListing(
  { filters = {}, q = '', sort = '', page = 1, limit = LIST_LIMIT }: { filters?: ListingFilters; q?: string; sort?: string; page?: number; limit?: number } = {},
  options?: { timeout?: number; retry?: boolean; signal?: AbortSignal },
) {
  const ctx = await listingContext();
  const res = await queryPublicView(
    view('products'),
    {
      q: q || undefined,
      where: listingWhere(filters),
      include: LIST_INCLUDE,
      sort: LIST_SORTS[sort] || LIST_SORTS[''],
      page: pageOf(page),
      limit: capOf(limit),
    },
    options,
  );
  return {
    products: toCatalog(res.records, ctx),
    total: res.total ?? res.records.length,
    page: res.page ?? pageOf(page),
    limit: res.limit ?? capOf(limit),
    received: res.records.length,
  };
}

export async function listingFacets({ sport }: { sport?: string } = {}) {
  const ctx = await listingContext();
  const records: ExeqraViewRecord[] = [];
  let total = 0;
  for (let page = 1; page <= 50; page++) {
    const r = await queryPublicView(
      view('products'),
      {
        where: listingWhere({ sport }),
        select: [
          'product_id',
          'product_name',
          'slug',
          'team_name',
          'kit',
          'season',
          'color',
          'selling_price',
          'sport',
          'jersey_version',
          'display_order',
          'primary_image_url',
        ],
        include: {
          product_variants: { select: ['size', 'available_quantity', 'stock_status', 'is_active'], limit: 20 },
          product_category_mappings: { select: ['category_id'], limit: 10 },
        },
        sort: byOrder,
        page,
        limit: LIST_LIMIT,
      },
      { retry: true },
    );
    records.push(...r.records);
    total = r.total ?? records.length;
    if (r.records.length < LIST_LIMIT || records.length >= total) break;
  }
  return { products: toCatalog(records, ctx), total };
}

export async function countListing(filters: ListingFilters = {}) {
  const r = await queryPublicView(view('products'), { where: listingWhere(filters), select: ['product_id'], limit: 1 }, { retry: true });
  return r.total ?? r.records.length;
}

export async function queryCollectionPage(slug: string, { page = 1, limit = LIST_LIMIT } = {}) {
  const ctx = await listingContext();
  const found = await queryPublicView(
    view('collections'),
    {
      where: eq('slug', slug),
      select: ['collection_id', 'collection_name', 'slug', 'description', 'banner_image_url', 'meta_title', 'meta_description'],
      limit: 1,
    },
    { retry: true },
  );
  const collection = found.records[0]?.data;
  if (!collection) return { notFound: true as const, collection: null, products: [] as CatalogProduct[], total: 0 };
  const size = capOf(limit);
  const items = await queryPublicView(
    view('collectionItems'),
    {
      where: eq('collection_id', collection.collection_id),
      select: ['product_id', 'display_order'],
      sort: byOrder,
      page: pageOf(page),
      limit: size,
    },
    { retry: true },
  );
  const ids = items.records.map((r) => r.data.product_id).filter(Boolean) as string[];
  let products: CatalogProduct[] = [];
  if (ids.length) {
    const res = await queryPublicView(view('products'), { where: listingWhere({ productIds: ids }), include: LIST_INCLUDE, limit: size }, { retry: true });
    const at = new Map(ids.map((id, i) => [id, i]));
    products = toCatalog(res.records, ctx).sort((a, b) => (at.get(a.productId ?? '') ?? 1e6) - (at.get(b.productId ?? '') ?? 1e6));
  }
  return {
    notFound: false as const,
    collection,
    products,
    total: items.total ?? ids.length,
    received: ids.length,
    page: pageOf(page),
    limit: size,
  };
}