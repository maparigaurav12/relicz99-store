import {
  campaignsView,
  productsLinkView,
  fetchView,
  resolveCouponEligibility,
} from '@/lib/matchday-refs';

export const COUPONS_VIEW = 'vw_7a7c74a0c03ab585';
const CODE = /^[A-Z0-9][A-Z0-9_-]{1,23}$/;
const round = (n: number) => Math.round(n * 100) / 100;
const text = (v: unknown) =>
  typeof v === 'string'
    ? v.trim()
    : typeof v === 'number' && Number.isFinite(v)
      ? String(v)
      : '';
export const normaliseCode = (v: unknown) => text(v).toUpperCase().replace(/\s+/g, '');

export function codesFrom(body: Record<string, unknown>) {
  const raw = [
    ...(Array.isArray(body.coupon_codes) ? body.coupon_codes : []),
    ...text(body.coupon_code).split(','),
  ];
  return [...new Set(raw.map(normaliseCode).filter((c): c is string => CODE.test(c)))].slice(0, 3);
}

const moment = (v: unknown, end?: boolean) => {
  const s = text(v);
  return s
    ? Date.parse(
        /^\d{4}-\d\d-\d\d$/.test(s)
          ? s + (end ? 'T23:59:59+05:30' : 'T00:00:00+05:30')
          : s,
      )
    : NaN;
};

export function couponsViewUrl(env: NodeJS.ProcessEnv | Record<string, string | undefined> = {}) {
  const base = (env.EXEQRA_BASE_URL?.trim() || 'https://api.exeqra.com')
    .replace(/\/+$/, '')
    .replace(/\/api$/i, '');
  const view = env.EXEQRA_COUPONS_VIEW?.trim() || COUPONS_VIEW;
  return base + '/api/public/views/' + encodeURIComponent(view) + '/query';
}

export async function fetchCoupons(
  env: NodeJS.ProcessEnv | Record<string, string | undefined>,
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  const all: Record<string, unknown>[] = [];
  for (let page = 1; page <= 10; page++) {
    const res = await fetchImpl(couponsViewUrl(env), {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ page, limit: 50 }),
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error('coupons view answered ' + res.status);
    const data = (await res.json()) as { records?: { data?: Record<string, unknown> }[]; total?: number };
    const records = Array.isArray(data?.records) ? data.records : [];
    all.push(
      ...records
        .map((r) => r?.data || r)
        .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object')),
    );
    if (records.length < 50 || (Number.isFinite(data.total) && page * 50 >= (data.total as number))) {
      break;
    }
  }
  return all;
}

export function eligibleIds(c: Record<string, unknown> | null | undefined): string[] {
  const v = c?.eligible_product_ids;
  const one = (x: unknown) =>
    typeof x === 'object' && x
      ? text((x as { product_id?: unknown; id?: unknown }).product_id ?? (x as { id?: unknown }).id)
      : text(x);
  if (Array.isArray(v)) {
    return [
      ...new Set(
        v
          .flatMap((x) =>
            Array.isArray(x) ? eligibleIds({ eligible_product_ids: x }) : [one(x)],
          )
          .filter(Boolean)
          .map((s) => s.toUpperCase()),
      ),
    ];
  }
  const s = text(v);
  if (!s) return [];
  if (s.startsWith('[')) {
    try {
      return eligibleIds({ eligible_product_ids: JSON.parse(s) });
    } catch {
      /* legacy */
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
}

export function discountFor(
  c: Record<string, unknown> | null | undefined,
  subtotal: number,
  now = Date.now(),
  items: { product_id?: unknown; line_total?: unknown }[] | null = null,
): number | null {
  if (!c || c.is_active === false) return null;
  const limit = Number(c.usage_limit) || 0;
  if (limit > 0 && Number(c.used_count) >= limit) return null;
  const starts = moment(c.starts_at);
  const ends = moment(c.ends_at, true);
  if (!Number.isNaN(starts) && now < starts) return null;
  if (!Number.isNaN(ends) && now > ends) return null;
  if (!(subtotal > 0) || subtotal < (Number(c.min_order_amount) || 0)) return null;
  const only = eligibleIds(c);
  if (only.length) {
    if (!Array.isArray(items)) return null;
    const eligible = round(
      items
        .filter((i) => only.includes(text(i.product_id).toUpperCase()))
        .reduce((s, i) => s + (Number(i.line_total) || 0), 0),
    );
    if (!(eligible > 0)) return null;
    subtotal = eligible;
  }
  const value = Number(c.discount_value) || 0;
  if (!(value > 0)) return null;
  const percent = /PERCENT/i.test(text(c.discount_type));
  const cap = Number(c.max_discount_amount) > 0 ? Number(c.max_discount_amount) : Infinity;
  const discount = round(Math.min(subtotal, cap, percent ? Math.round((subtotal * value) / 100) : value));
  return discount > 0 ? discount : null;
}

export type ResolvedCoupon = {
  coupon_id: string;
  coupon_code: string;
  discount_amount: number;
  campaign_id?: string;
};

export async function resolveCoupon(
  body: Record<string, unknown>,
  {
    signedIn,
    subtotal,
    items = null,
    env = process.env,
    fetch: fetchImpl = globalThis.fetch,
    log = console.error,
    now = Date.now(),
  }: {
    signedIn: boolean;
    subtotal: number;
    items?: { product_id?: unknown; line_total?: unknown }[] | null;
    env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
    fetch?: typeof fetch;
    log?: (msg: string) => void;
    now?: number;
  },
): Promise<ResolvedCoupon | null> {
  const codes = codesFrom(body);
  if (!codes.length || !signedIn) return null;
  let list: Record<string, unknown>[];
  try {
    list = await fetchCoupons(env, fetchImpl);
  } catch (e) {
    log(
      'EXEQRA coupons view didn’t answer, so the enquiry is recorded without a coupon: ' +
        ((e as Error)?.name || 'error'),
    );
    return null;
  }
  for (const code of codes) {
    let c = list.find((x) => normaliseCode(x.code) === code);
    if (c) c = await withMatchdayEligibility(c, env, fetchImpl, log);
    const discount = discountFor(c, subtotal, now, items);
    if (discount && c) {
      return {
        coupon_id: text(c.coupon_id),
        coupon_code: code,
        discount_amount: discount,
        ...(text(c.campaign_id) && { campaign_id: text(c.campaign_id) }),
      };
    }
  }
  return null;
}

async function withMatchdayEligibility(
  c: Record<string, unknown>,
  env: NodeJS.ProcessEnv | Record<string, string | undefined>,
  fetchImpl: typeof fetch,
  log: (msg: string) => void,
) {
  try {
    const [campaigns, mappings] = await Promise.all([
      fetchView(env, campaignsView(env), fetchImpl),
      fetchView(env, productsLinkView(env), fetchImpl),
    ]);
    const resolved = resolveCouponEligibility([c], campaigns, mappings);
    return (resolved?.[0] as Record<string, unknown>) || c;
  } catch (e) {
    log(
      'EXEQRA matchday references didn’t answer, so the coupon’s own eligible jerseys are used: ' +
        ((e as Error)?.name || 'error'),
    );
    return c;
  }
}