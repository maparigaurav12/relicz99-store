// Normalized Matchday references in EXEQRA.
// "Matchday Campaigns".coupon_id references "Coupons", and the join collection "Matchday Campaign Products" links each campaign
// to its Home and Away jerseys ({ mapping_id, campaign_id, product_id, side: HOME | AWAY, is_active }).
// These two are the source of truth. The older text fields (home_product_ids, away_product_ids, eligible_product_ids,
// coupon_code, discount_percentage) are only used when a campaign has no active product links, or no linked coupon.

export const MATCHDAY_CAMPAIGNS_VIEW = 'vw_af603cf8cd3005e0';
export const MATCHDAY_PRODUCTS_VIEW = 'vw_56be3ba36dec0f0a';
export const COUPONS_VIEW = 'vw_7a7c74a0c03ab585';

const text = (v: unknown) =>
  typeof v === 'string'
    ? v.trim()
    : typeof v === 'number' && Number.isFinite(v)
      ? String(v)
      : '';

const dataOf = (r: unknown): Record<string, unknown> | null =>
  r && typeof r === 'object' && (r as { data?: unknown }).data && typeof (r as { data: unknown }).data === 'object'
    ? ((r as { data: Record<string, unknown> }).data)
    : r && typeof r === 'object'
      ? (r as Record<string, unknown>)
      : null;

// A reference field may arrive as the matched value, or as an object ({ value }, { coupon_id }, { data: {...} }) or a one-item list.
export function refValue(v: unknown, ...keys: string[]): string {
  if (Array.isArray(v)) return v.length ? refValue(v[0], ...keys) : '';
  if (v && typeof v === 'object') {
    const d = dataOf(v);
    for (const k of [...keys, 'value', 'id', '_id']) {
      const s = refValue(d?.[k], ...keys.filter((x) => x !== k));
      if (s) return s;
    }
    return '';
  }
  return text(v);
}

const off = (v: unknown) => v === false || /^(false|no|0)$/i.test(text(v));

export function idList(v: unknown): string[] {
  if (Array.isArray(v)) {
    return [
      ...new Set(
        v.flatMap((x) =>
          idList(x && typeof x === 'object' ? refValue(x, 'product_id') : x),
        ),
      ),
    ];
  }
  const s = text(v);
  if (!s) return [];
  if (s.startsWith('[')) {
    try {
      return idList(JSON.parse(s));
    } catch {
      /* legacy */
    }
  }
  return [
    ...new Set(
      s
        .split(/[,;|\n]/)
        .map((x) => x.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean),
    ),
  ];
}

export function viewUrl(env: NodeJS.ProcessEnv | Record<string, string | undefined>, view: string) {
  const base = (env?.EXEQRA_BASE_URL?.trim() || 'https://api.exeqra.com')
    .replace(/\/+$/, '')
    .replace(/\/api$/i, '');
  return base + '/api/public/views/' + encodeURIComponent(view) + '/query';
}

// Every record of a public view, as its data objects.
export async function fetchView(
  env: NodeJS.ProcessEnv | Record<string, string | undefined>,
  view: string,
  fetchImpl: typeof fetch = globalThis.fetch,
  { limit = 100, timeout = 8000 }: { limit?: number; timeout?: number } = {},
) {
  const all: Record<string, unknown>[] = [];
  const url = viewUrl(env, view);
  for (let page = 1; page <= 20; page++) {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ page, limit }),
      redirect: 'error',
      signal: AbortSignal.timeout(timeout),
    });
    if (!res.ok) throw new Error('view ' + view + ' answered ' + res.status);
    const data = (await res.json()) as {
      records?: unknown[];
      rows?: unknown[];
      data?: unknown[];
      total?: number;
    };
    const records = Array.isArray(data?.records)
      ? data.records
      : Array.isArray(data?.rows)
        ? data.rows
        : Array.isArray(data?.data)
          ? data.data
          : [];
    all.push(
      ...records
        .map(dataOf)
        .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object')),
    );
    if (records.length < limit || (Number.isFinite(data?.total) && page * limit >= (data.total as number))) {
      break;
    }
  }
  return all;
}

export const campaignsView = (env: NodeJS.ProcessEnv | Record<string, string | undefined>) =>
  env?.EXEQRA_MATCHDAY_VIEW?.trim() || MATCHDAY_CAMPAIGNS_VIEW;
export const productsLinkView = (env: NodeJS.ProcessEnv | Record<string, string | undefined>) =>
  env?.EXEQRA_MATCHDAY_PRODUCTS_VIEW?.trim() || MATCHDAY_PRODUCTS_VIEW;
export const couponsView = (env: NodeJS.ProcessEnv | Record<string, string | undefined>) =>
  env?.EXEQRA_COUPONS_VIEW?.trim() || COUPONS_VIEW;

// Active product links grouped by campaign: Map(campaign_id -> { home: [], away: [], all: [] }).
export function linksByCampaign(mappings: unknown[] | null | undefined) {
  const out = new Map<string, { home: string[]; away: string[]; all: string[] }>();
  for (const m of mappings || []) {
    const d = dataOf(m);
    if (!d || off(d.is_active)) continue;
    const campaign = refValue(d.campaign_id, 'campaign_id');
    const product = refValue(d.product_id, 'product_id');
    if (!campaign || !product) continue;
    const side = text(d.side).toUpperCase();
    if (!out.has(campaign)) out.set(campaign, { home: [], away: [], all: [] });
    const g = out.get(campaign)!;
    if (side === 'HOME' && !g.home.includes(product)) g.home.push(product);
    if (side === 'AWAY' && !g.away.includes(product)) g.away.push(product);
    if (!g.all.includes(product)) g.all.push(product);
  }
  return out;
}

const same = (a: string, b: string) =>
  a && b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

export function couponForCampaign(
  campaign: unknown,
  coupons: unknown[] | null | undefined,
): Record<string, unknown> | null {
  const d = dataOf(campaign) || {};
  const ref = refValue(d.coupon_id, 'coupon_id', 'code');
  if (!ref) return null;
  return (
    (coupons || [])
      .map(dataOf)
      .find(
        (c) =>
          c &&
          (same(refValue(c.coupon_id, 'coupon_id'), ref) || same(text(c.code), ref)),
      ) || null
  );
}

export function resolveCampaigns(
  campaigns: unknown[] | null | undefined,
  mappings: unknown[] | null | undefined,
  coupons: unknown[] | null | undefined,
) {
  const links = mappings ? linksByCampaign(mappings) : new Map();
  return (campaigns || []).map((record) => {
    const wrapped =
      record &&
      typeof record === 'object' &&
      (record as { data?: unknown }).data &&
      typeof (record as { data: unknown }).data === 'object';
    const d = { ...(wrapped ? (record as { data: Record<string, unknown> }).data : (record as Record<string, unknown>)) };
    const id = refValue(d.campaign_id, 'campaign_id') || text((record as { _id?: unknown })?._id);
    const g = links.get(id);
    if (g && g.all.length) {
      d.home_product_ids = g.home.join(',');
      d.away_product_ids = g.away.join(',');
      d.eligible_product_ids = g.all.join(',');
      d.product_ids = g.all.join(',');
      d.products_source = 'references';
    } else d.products_source = 'legacy';
    const coupon = coupons ? couponForCampaign(d, coupons) : null;
    if (coupon) {
      d.coupon_id = refValue(coupon.coupon_id, 'coupon_id') || refValue(d.coupon_id, 'coupon_id');
      if (text(coupon.code)) d.coupon_code = text(coupon.code).toUpperCase();
      const value = Number(coupon.discount_value);
      if (/PERCENT/i.test(text(coupon.discount_type)) && value > 0 && value <= 100) {
        d.discount_percentage = value;
      }
      d.coupon = {
        coupon_id: d.coupon_id,
        code: text(coupon.code).toUpperCase(),
        coupon_type: text(coupon.coupon_type),
        discount_type: text(coupon.discount_type),
        discount_value: Number.isFinite(value) ? value : null,
        starts_at: text(coupon.starts_at),
        ends_at: text(coupon.ends_at),
        is_active: !off(coupon.is_active),
        description: text(coupon.description),
      };
      d.coupon_source = 'references';
    } else {
      const ref = refValue(d.coupon_id, 'coupon_id');
      if (ref) d.coupon_id = ref;
      else delete d.coupon_id;
      d.coupon_source = 'legacy';
    }
    return wrapped ? { ...(record as object), data: d } : d;
  });
}

export function campaignForCoupon(
  coupon: unknown,
  campaigns: unknown[] | null | undefined,
): Record<string, unknown> | null {
  const c = dataOf(coupon) || {};
  const cid = refValue(c.coupon_id, 'coupon_id');
  const code = text(c.code).toUpperCase();
  const list = (campaigns || []).map(dataOf).filter(Boolean) as Record<string, unknown>[];
  const byRef =
    cid || code
      ? list.find((k) => {
          const ref = refValue(k.coupon_id, 'coupon_id', 'code');
          return ref && (same(ref, cid) || same(ref, code));
        }) || null
      : null;
  if (byRef) return byRef;
  const legacy = refValue(c.campaign_id, 'campaign_id');
  return legacy
    ? list.find((k) => same(refValue(k.campaign_id, 'campaign_id'), legacy)) || null
    : null;
}

export function resolveCouponEligibility(
  coupons: unknown[] | null | undefined,
  campaigns: unknown[] | null | undefined,
  mappings: unknown[] | null | undefined,
) {
  if (!campaigns || !mappings) return coupons;
  const links = linksByCampaign(mappings);
  return (coupons || []).map((coupon) => {
    const c = dataOf(coupon);
    if (!c) return coupon;
    const matchday =
      /MATCHDAY/i.test(text(c.coupon_type)) ||
      Boolean(refValue(c.campaign_id, 'campaign_id')) ||
      (campaigns || []).some((k) => {
        const ref = refValue(dataOf(k)?.coupon_id, 'coupon_id', 'code');
        return ref && (same(ref, refValue(c.coupon_id, 'coupon_id')) || same(ref, text(c.code)));
      });
    if (!matchday) return coupon;
    const campaign = campaignForCoupon(c, campaigns);
    const g = campaign && links.get(refValue(campaign.campaign_id, 'campaign_id'));
    if (!g || !g.all.length) return coupon;
    const next = { ...c, eligible_product_ids: g.all.join(',') };
    return coupon &&
      typeof coupon === 'object' &&
      (coupon as { data?: unknown }).data &&
      typeof (coupon as { data: unknown }).data === 'object'
      ? { ...(coupon as object), data: next }
      : next;
  });
}

export async function loadNormalized(
  env: NodeJS.ProcessEnv | Record<string, string | undefined>,
  fetchImpl: typeof fetch = globalThis.fetch,
  { needCoupons = true }: { needCoupons?: boolean } = {},
) {
  const soft = <T>(p: Promise<T>) => p.catch(() => null);
  const [campaigns, mappings, coupons] = await Promise.all([
    fetchView(env, campaignsView(env), fetchImpl),
    soft(fetchView(env, productsLinkView(env), fetchImpl)),
    needCoupons
      ? soft(fetchView(env, couponsView(env), fetchImpl, { limit: 50 }))
      : Promise.resolve(null),
  ]);
  return { campaigns, mappings, coupons };
}