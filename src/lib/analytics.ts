'use client';

import type { CatalogProduct } from '@/lib/types/product';

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

const CURRENCY = 'INR';

export function track(name: string, params: Record<string, unknown> = {}): boolean {
  try {
    if (typeof window === 'undefined' || typeof window.gtag !== 'function') return false;
    window.gtag('event', name, params);
    return true;
  } catch {
    return false;
  }
}

const idOf = (p: CatalogProduct | { productId?: string; id?: number }) =>
  String(p?.productId || (p?.id != null ? 'R99-P' + String(p.id).padStart(3, '0') : '')).toUpperCase();

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const round = (v: unknown) => Math.round(num(v) * 100) / 100;

export function item(
  product: CatalogProduct | null | undefined,
  { size, quantity, price }: { size?: string; quantity?: number; price?: number } = {},
) {
  const unit = price ?? product?.price;
  return {
    item_id: idOf(product || {}),
    item_name: product?.name || '',
    ...(product?.category && { item_category: product.category }),
    ...(size && { item_variant: size }),
    ...(unit != null && { price: round(unit) }),
    ...(quantity != null && { quantity: num(quantity) }),
  };
}

const sum = (items: { price?: number; quantity?: number }[]) =>
  round(items.reduce((s, i) => s + num(i.price) * (i.quantity ?? 1), 0));

function matchdayLink() {
  if (typeof window === 'undefined') return null;
  try {
    const link = JSON.parse(sessionStorage.getItem('r99-matchday') || 'null') as {
      campaign?: string;
      path?: string;
    } | null;
    return link && link.campaign && link.path === location.pathname ? link : null;
  } catch {
    return null;
  }
}

let campaignsPromise: Promise<unknown[]> | undefined;
function campaigns() {
  if (typeof window === 'undefined') return Promise.resolve([]);
  campaignsPromise ||= fetch('/api/matchday', { credentials: 'omit', signal: AbortSignal.timeout(8000) })
    .then((r) => (r.ok ? r.json() : { active: [], upcoming: [], closed: [] }))
    .then((d: { active?: unknown[]; upcoming?: unknown[]; closed?: unknown[] }) => [
      ...(d.active || []),
      ...(d.upcoming || []),
      ...(d.closed || []),
    ])
    .catch(() => []);
  return campaignsPromise;
}

export async function matchdayAttribution(): Promise<Record<string, string>> {
  const link = matchdayLink();
  if (!link) return {};
  const list = (await campaigns()) as {
    slug?: string;
    campaign_id?: string;
    match_title?: string;
  }[];
  const c = list.find((x) => String(x.slug).toLowerCase() === link.campaign);
  const out: Record<string, string> = {
    campaign: String(c?.campaign_id || link.campaign),
    promotion_id: String(c?.campaign_id || link.campaign),
    promotion_name: String(c?.match_title || link.campaign),
  };
  const team = (link as { team?: string }).team;
  if (team) out.creative_name = team;
  return out;
}

export async function viewItem(product: CatalogProduct) {
  try {
    const promo = await matchdayAttribution();
    const it = {
      ...item(product),
      ...(promo.promotion_id && { promotion_id: promo.promotion_id, promotion_name: promo.promotion_name }),
    };
    track('view_item', {
      currency: CURRENCY,
      value: num(it.price),
      items: [it],
      ...(promo.campaign && { campaign: promo.campaign, promotion_name: promo.promotion_name }),
    });
  } catch {
    /* noop */
  }
}

export function addToCart(product: CatalogProduct, size: string, quantity: number, price: number) {
  if (!(quantity > 0)) return;
  const it = item(product, { size, quantity, price });
  track('add_to_cart', { currency: CURRENCY, value: sum([it]), items: [it] });
}

export function removeFromCart(product: CatalogProduct, size: string, quantity: number, price: number) {
  if (!(quantity > 0)) return;
  const it = item(product, { size, quantity, price });
  track('remove_from_cart', { currency: CURRENCY, value: sum([it]), items: [it] });
}

export function cartChange(
  kind: string,
  lines: { product: CatalogProduct; size: string; quantity: number; price: number }[],
) {
  const items = lines.filter((l) => l.quantity > 0).map((l) => item(l.product, l));
  if (items.length) track(kind, { currency: CURRENCY, value: sum(items), items });
}

export function selectPromotion(opts: {
  campaignId?: string;
  matchTitle?: string;
  team?: string;
  product?: CatalogProduct;
}) {
  track('select_promotion', {
    promotion_id: opts.campaignId || '',
    promotion_name: opts.matchTitle || '',
    ...(opts.team && { creative_name: opts.team }),
    ...(opts.product && { items: [item(opts.product)] }),
  });
}

export function matchdayCouponCopy(code: string, opts: { campaignId?: string; matchTitle?: string } = {}) {
  track('matchday_coupon_copy', {
    coupon: code,
    ...(opts.campaignId && { promotion_id: opts.campaignId, campaign: opts.campaignId }),
    ...(opts.matchTitle && { promotion_name: opts.matchTitle }),
  });
}

export function applyCoupon(code: string, opts: { discount?: number; value?: number } = {}) {
  track('apply_coupon', {
    coupon: code,
    currency: CURRENCY,
    discount: round(opts.discount),
    value: round(opts.value),
  });
}

export async function checkoutEnquiry({
  lines = [],
  deal = {} as { total?: number; codes?: string[] },
  source = '',
}: {
  lines?: { product: CatalogProduct; size: string; quantity: number; price: number }[];
  deal?: { total?: number; codes?: string[] };
  source?: string;
} = {}) {
  try {
    const promo = source === 'product' ? await matchdayAttribution() : {};
    const items = lines.map((l) => item(l.product, { size: l.size, quantity: l.quantity, price: l.price }));
    const coupon = (deal.codes || []).join(',');
    const params = {
      currency: CURRENCY,
      value: round(deal.total ?? sum(items)),
      ...(coupon && { coupon }),
      items,
      ...(promo.campaign && { campaign: promo.campaign, promotion_name: promo.promotion_name }),
      ...(source && { enquiry_source: source }),
    };
    track('begin_checkout', params);
    track('whatsapp_enquiry_start', params);
  } catch {
    /* noop */
  }
}

export function search(term: string) {
  const q = String(term || '').trim();
  if (q) track('search', { search_term: q });
}