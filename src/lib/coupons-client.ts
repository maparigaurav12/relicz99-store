import { storeConfig } from '@/lib/store-config';
import { money } from '@/lib/format';

export type CouponWho = { signedIn: boolean; userId: string };

export type CouponItem = {
  id: number;
  productId?: string;
  slug?: string;
  category?: string;
  size?: string;
  price: number;
  quantity: number;
};

export type ShopCoupon = {
  couponId?: string;
  description?: string;
  couponType?: string;
  code: string;
  type: 'percent' | 'fixed';
  value: number;
  minCartValue?: number;
  maxDiscount?: number;
  startsAt?: string;
  expiresAt?: string;
  maxUses?: number;
  creatorCode?: boolean | string;
  productIds?: string[];
  matchday?: boolean;
  campaignId?: string;
  stackable?: boolean;
  enabled?: boolean;
  usedUp?: boolean;
  isPublic?: boolean;
  firstOrderOnly?: boolean;
  singleUsePerCustomer?: boolean;
  categories?: string[];
};

export type CouponResult = {
  ok: boolean;
  code: string;
  discount: number;
  eligibleSubtotal: number;
  message: string;
  note: string;
};

export type DealResult = {
  subtotal: number;
  discount: number;
  total: number;
  codes: string[];
  creator: string;
  results: CouponResult[];
  referral?: string;
};

const CODE = /^[A-Z0-9][A-Z0-9_-]{1,23}$/;
export const normaliseCode = (v: unknown) => String(v ?? '').trim().toUpperCase().replace(/\s+/g, '');
export const isCode = (code: string) => CODE.test(code);
export const SIGN_IN_TO_USE = 'Sign in to apply coupon codes.';
export const signedInAs = (who: CouponWho) => Boolean(who?.signedIn === true && who.userId);

export const moment = (date: string, end?: boolean) =>
  Date.parse(/^\d{4}-\d\d-\d\d$/.test(date) ? date + (end ? 'T23:59:59+05:30' : 'T00:00:00+05:30') : date);

export const WELCOME5: ShopCoupon = {
  code: 'WELCOME5',
  type: 'percent',
  value: 5,
  firstOrderOnly: true,
  stackable: false,
  enabled: false,
};

export function listableCoupon(c: ShopCoupon) {
  return (
    c.enabled !== false &&
    !c.usedUp &&
    !c.creatorCode &&
    !/PRIVATE|HIDDEN|CREATOR/.test(c.couponType || '') &&
    c.isPublic !== false
  );
}

export function evaluateCoupon(coupon: ShopCoupon | undefined, items: CouponItem[], now = Date.now(), who: CouponWho): CouponResult {
  const code = coupon?.code || '';
  const no = (message: string, eligibleSubtotal = 0): CouponResult => ({
    ok: false,
    code,
    discount: 0,
    eligibleSubtotal,
    message,
    note: '',
  });
  if (!signedInAs(who)) return no(SIGN_IN_TO_USE);
  if (!coupon || coupon.enabled === false) return no('We don’t recognise that code.');
  if (coupon.usedUp) return no(code + ' has been fully used.');
  if (coupon.startsAt && now < moment(coupon.startsAt)) return no(code + ' isn’t active yet.');
  if (coupon.expiresAt && now > moment(coupon.expiresAt, true)) return no(code + ' has expired.');
  const keys = (i: CouponItem) =>
    [String(i.id), i.productId, i.slug, 'R99-P' + String(i.id).padStart(3, '0')]
      .filter(Boolean)
      .map((k) => String(k).toUpperCase());
  const only = coupon.productIds?.length ? coupon.productIds.map((k) => String(k).toUpperCase()) : null;
  const eligible = items.filter(
    (i) =>
      (!coupon.categories?.length || coupon.categories.includes(i.category || '')) &&
      (!only || keys(i).some((k) => only.includes(k))),
  );
  const subtotal = eligible.reduce((sum, i) => sum + i.price * i.quantity, 0);
  if (!subtotal) {
    return no(
      !items.length
        ? code + ' is saved for your next jersey.'
        : coupon.productIds?.length
          ? code + ' doesn’t cover the jerseys in your bag.'
          : code + ' only covers ' + (coupon.categories || []).join(' and ') + ' jerseys.',
    );
  }
  if (subtotal < (coupon.minCartValue || 0)) {
    return no(
      'Add ' +
        money((coupon.minCartValue || 0) - subtotal) +
        ' more' +
        (coupon.categories?.length ? ' of ' + coupon.categories.join(' or ') + ' jerseys' : '') +
        ' to use ' +
        code +
        '.',
      subtotal,
    );
  }
  const discount = Math.min(
    subtotal,
    coupon.maxDiscount && coupon.maxDiscount > 0 ? coupon.maxDiscount : Infinity,
    coupon.type === 'percent' ? Math.round((subtotal * coupon.value) / 100) : coupon.value,
  );
  const note = coupon.firstOrderOnly
    ? 'First-order eligibility confirmed on WhatsApp.'
    : coupon.singleUsePerCustomer
      ? 'One use per customer, confirmed on WhatsApp.'
      : coupon.maxUses
        ? 'Limited uses, confirmed on WhatsApp.'
        : '';
  return {
    ok: true,
    code,
    discount,
    eligibleSubtotal: subtotal,
    message: discount ? code + ' applied' : 'Creator code ' + code + ' added',
    note,
  };
}

export function stackError(coupon: ShopCoupon, applied: ShopCoupon[]) {
  const clash = applied.find((c) => !c.stackable) || (applied.length && !coupon.stackable ? applied[0] : null);
  return clash ? coupon.code + ' can’t be combined with ' + clash.code + '. Remove ' + clash.code + ' to use it.' : '';
}

export function applyCoupons(coupons: ShopCoupon[], codes: string[], items: CouponItem[], now = Date.now(), who: CouponWho): DealResult {
  const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const used: ShopCoupon[] = [];
  const results: CouponResult[] = [];
  if (!signedInAs(who)) return { subtotal, discount: 0, total: subtotal, codes: [], creator: '', results };
  let discount = 0;
  for (const code of codes) {
    const coupon = coupons.find((c) => c.code === code);
    if (!coupon) continue;
    const clash = stackError(coupon, used);
    const r = clash
      ? { ok: false, code, discount: 0, eligibleSubtotal: 0, message: clash, note: '' }
      : evaluateCoupon(coupon, items, now, who);
    if (r.ok) {
      r.discount = Math.min(r.discount, subtotal - discount);
      discount += r.discount;
      used.push(coupon);
    }
    results.push(r);
  }
  const creator =
    used.map((c) => (c.creatorCode === true ? c.code : (c.creatorCode as string | undefined))).find(Boolean) || '';
  return { subtotal, discount, total: subtotal - discount, codes: used.map((c) => c.code), creator, results };
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export function exeqraCoupon(record: { data?: Record<string, unknown> } | Record<string, unknown>): ShopCoupon | null {
  const d = ('data' in record && record.data ? record.data : record) as Record<string, unknown>;
  const kind = text(d.discount_type).toUpperCase();
  const limit = Number(d.usage_limit) || 0;
  const eligibleIds = (v: unknown): string[] => {
    const one = (x: unknown) =>
      x && typeof x === 'object'
        ? text((x as { product_id?: unknown; id?: unknown }).product_id ?? (x as { id?: unknown }).id)
        : typeof x === 'number'
          ? String(x)
          : text(x);
    if (Array.isArray(v)) {
      return [
        ...new Set(
          v.flatMap((x) => (Array.isArray(x) ? eligibleIds(x) : [one(x)])).filter(Boolean).map((x) => x.toUpperCase()),
        ),
      ];
    }
    const s = text(v);
    if (!s) return [];
    if (s.startsWith('[')) {
      try {
        return eligibleIds(JSON.parse(s));
      } catch {
        /* ignore */
      }
    }
    return [
      ...new Set(
        s
          .split(/[,;|]/)
          .map((x) => x.trim().replace(/^["']|["']$/g, '').toUpperCase())
          .filter(Boolean),
      ),
    ];
  };
  const code = normaliseCode(d.code);
  if (!isCode(code)) return null;
  return {
    couponId: text(d.coupon_id) || (typeof d.coupon_id === 'number' ? String(d.coupon_id) : ''),
    description: text(d.description),
    couponType: text(d.coupon_type).toUpperCase(),
    code,
    type: /PERCENT/.test(kind) ? 'percent' : 'fixed',
    value: Number(d.discount_value) || 0,
    ...(Number(d.min_order_amount) > 0 && { minCartValue: Number(d.min_order_amount) }),
    ...(Number(d.max_discount_amount) > 0 && { maxDiscount: Number(d.max_discount_amount) }),
    ...(text(d.starts_at) && { startsAt: text(d.starts_at) }),
    ...(text(d.ends_at) && { expiresAt: text(d.ends_at) }),
    ...(limit > 0 && { maxUses: limit }),
    ...((d.creator_id || /CREATOR/i.test(text(d.coupon_type))) && { creatorCode: true }),
    ...(eligibleIds(d.eligible_product_ids).length && {
      productIds: eligibleIds(d.eligible_product_ids),
      matchday: true,
    }),
    ...(text(d.campaign_id) && { campaignId: text(d.campaign_id), matchday: true }),
    ...(/MATCHDAY/i.test(text(d.coupon_type)) && { matchday: true }),
    stackable:
      d.stackable === true &&
      !eligibleIds(d.eligible_product_ids).length &&
      !text(d.campaign_id) &&
      !/MATCHDAY/i.test(text(d.coupon_type)),
    enabled: d.is_active !== false,
    ...(limit > 0 && Number(d.used_count) >= limit && { usedUp: true }),
  };
}

export function dealFor(coupons: ShopCoupon[], savedCodes: string[], items: CouponItem[], who: CouponWho): DealResult {
  return applyCoupons(coupons, savedCodes, items, Date.now(), who);
}

export function couponCanApply(
  coupon: ShopCoupon,
  items: CouponItem[],
  who: CouponWho,
  applied: string[] = [],
  now = Date.now(),
) {
  return applied.includes(coupon.code) || evaluateCoupon(coupon, items, now, who).ok;
}

export function sortCouponsForBag(
  coupons: ShopCoupon[],
  items: CouponItem[],
  who: CouponWho,
  applied: string[] = [],
  now = Date.now(),
) {
  return [...coupons].sort(
    (a, b) => Number(couponCanApply(b, items, who, applied, now)) - Number(couponCanApply(a, items, who, applied, now)),
  );
}

export async function fetchPublicCoupons(): Promise<ShopCoupon[]> {
  const base = storeConfig.exeqra?.baseUrl?.replace(/\/+$/, '');
  const view = storeConfig.exeqra?.views?.coupons;
  if (!base || !view) return [];
  const url = base + '/api/public/views/' + encodeURIComponent(view) + '/query';
  const all: ShopCoupon[] = [];
  for (let page = 1; page <= 10; page++) {
    const r = await fetch(url, {
      method: 'POST',
      credentials: 'omit',
      signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ page, limit: 50 }),
    });
    if (!r.ok) throw new Error(String(r.status));
    const data = (await r.json()) as { records?: { data?: Record<string, unknown> }[]; total?: number };
    const records = Array.isArray(data?.records) ? data.records : [];
    all.push(...records.map(exeqraCoupon).filter((c): c is ShopCoupon => Boolean(c)));
    if (records.length < 50 || (Number.isFinite(data.total) && page * 50 >= (data.total as number))) break;
  }
  return all;
}