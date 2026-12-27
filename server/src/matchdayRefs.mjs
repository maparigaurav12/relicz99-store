// Normalized Matchday references in EXEQRA.
// "Matchday Campaigns".coupon_id references "Coupons", and the join collection "Matchday Campaign Products" links each campaign
// to its Home and Away jerseys ({ mapping_id, campaign_id, product_id, side: HOME | AWAY, is_active }).
// These two are the source of truth. The older text fields (home_product_ids, away_product_ids, eligible_product_ids,
// coupon_code, discount_percentage) are only used when a campaign has no active product links, or no linked coupon.

export const MATCHDAY_CAMPAIGNS_VIEW = 'vw_af603cf8cd3005e0';
export const MATCHDAY_PRODUCTS_VIEW = 'vw_56be3ba36dec0f0a';
export const COUPONS_VIEW = 'vw_7a7c74a0c03ab585';

const text = v => typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
const dataOf = r => r?.data && typeof r.data === 'object' ? r.data : r;

// A reference field may arrive as the matched value, or as an object ({ value }, { coupon_id }, { data: {...} }) or a one-item list.
export function refValue(v, ...keys) {
  if (Array.isArray(v)) return v.length ? refValue(v[0], ...keys) : '';
  if (v && typeof v === 'object') {
    const d = dataOf(v);
    for (const k of [...keys, 'value', 'id', '_id']) { const s = refValue(d?.[k], ...keys.filter(x => x !== k)); if (s) return s; }
    return '';
  }
  return text(v);
}

const off = v => v === false || /^(false|no|0)$/i.test(text(v));

export function idList(v) {
  if (Array.isArray(v)) return [...new Set(v.flatMap(x => idList(x && typeof x === 'object' ? refValue(x, 'product_id') : x)))];
  const s = text(v);
  if (!s) return [];
  if (s.startsWith('[')) { try { return idList(JSON.parse(s)); } catch {} }
  return [...new Set(s.split(/[,;|\n]/).map(x => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean))];
}

export function viewUrl(env, view) {
  const base = (env?.EXEQRA_BASE_URL?.trim() || 'https://api.exeqra.com').replace(/\/+$/, '').replace(/\/api$/i, '');
  return base + '/api/public/views/' + encodeURIComponent(view) + '/query';
}

// Every record of a public view, as its data objects.
export async function fetchView(env, view, fetchImpl = globalThis.fetch, { limit = 100, timeout = 8000 } = {}) {
  const all = [], url = viewUrl(env, view);
  for (let page = 1; page <= 20; page++) {
    const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ page, limit }), redirect: 'error', signal: AbortSignal.timeout(timeout) });
    if (!res.ok) throw new Error('view ' + view + ' answered ' + res.status);
    const data = await res.json(), records = Array.isArray(data?.records) ? data.records : Array.isArray(data?.rows) ? data.rows : Array.isArray(data?.data) ? data.data : [];
    all.push(...records.map(dataOf).filter(d => d && typeof d === 'object'));
    if (records.length < limit || (Number.isFinite(data?.total) && page * limit >= data.total)) break;
  }
  return all;
}

export const campaignsView = env => env?.EXEQRA_MATCHDAY_VIEW?.trim() || MATCHDAY_CAMPAIGNS_VIEW;
export const productsLinkView = env => env?.EXEQRA_MATCHDAY_PRODUCTS_VIEW?.trim() || MATCHDAY_PRODUCTS_VIEW;
export const couponsView = env => env?.EXEQRA_COUPONS_VIEW?.trim() || COUPONS_VIEW;

// Active product links grouped by campaign: Map(campaign_id -> { home: [], away: [], all: [] }).
// A link counts unless is_active is explicitly false. Links without a campaign or product are skipped.
export function linksByCampaign(mappings) {
  const out = new Map();
  for (const m of mappings || []) {
    const d = dataOf(m);
    if (!d || off(d.is_active)) continue;
    const campaign = refValue(d.campaign_id, 'campaign_id'), product = refValue(d.product_id, 'product_id');
    if (!campaign || !product) continue;
    const side = text(d.side).toUpperCase();
    if (!out.has(campaign)) out.set(campaign, { home: [], away: [], all: [] });
    const g = out.get(campaign);
    if (side === 'HOME' && !g.home.includes(product)) g.home.push(product);
    if (side === 'AWAY' && !g.away.includes(product)) g.away.push(product);
    if (!g.all.includes(product)) g.all.push(product);
  }
  return out;
}

const same = (a, b) => a && b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

// The Coupons record a campaign links to through coupon_id, or null.
export function couponForCampaign(campaign, coupons) {
  const d = dataOf(campaign) || {};
  const ref = refValue(d.coupon_id, 'coupon_id', 'code');
  if (!ref) return null;
  return (coupons || []).map(dataOf).find(c => c && (same(refValue(c.coupon_id, 'coupon_id'), ref) || same(c.code, ref))) || null;
}

// Campaign records with product ids and coupon details resolved from the normalized collections.
// mappings / coupons may be null when that view didn't answer; the legacy text fields are then kept.
export function resolveCampaigns(campaigns, mappings, coupons) {
  const links = mappings ? linksByCampaign(mappings) : new Map();
  return (campaigns || []).map(record => {
    const wrapped = record?.data && typeof record.data === 'object';
    const d = { ...(wrapped ? record.data : record) };
    const id = refValue(d.campaign_id, 'campaign_id') || text(record?._id);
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
      if (/PERCENT/i.test(text(coupon.discount_type)) && value > 0 && value <= 100) d.discount_percentage = value;
      d.coupon = {
        coupon_id: d.coupon_id, code: text(coupon.code).toUpperCase(), coupon_type: text(coupon.coupon_type),
        discount_type: text(coupon.discount_type), discount_value: Number.isFinite(value) ? value : null,
        starts_at: text(coupon.starts_at), ends_at: text(coupon.ends_at), is_active: !off(coupon.is_active), description: text(coupon.description)
      };
      d.coupon_source = 'references';
    } else {
      const ref = refValue(d.coupon_id, 'coupon_id');
      if (ref) d.coupon_id = ref; else delete d.coupon_id;
      d.coupon_source = 'legacy';
    }
    return wrapped ? { ...record, data: d } : d;
  });
}

// The campaign that owns a coupon: the one whose coupon_id references it, else the one named by the coupon's legacy campaign_id.
export function campaignForCoupon(coupon, campaigns) {
  const c = dataOf(coupon) || {};
  const cid = refValue(c.coupon_id, 'coupon_id'), code = text(c.code).toUpperCase();
  const list = (campaigns || []).map(dataOf).filter(Boolean);
  const byRef = cid || code ? list.find(k => { const ref = refValue(k.coupon_id, 'coupon_id', 'code'); return ref && (same(ref, cid) || same(ref, code)); }) : null;
  if (byRef) return byRef;
  const legacy = refValue(c.campaign_id, 'campaign_id');
  return legacy ? list.find(k => same(refValue(k.campaign_id, 'campaign_id'), legacy)) || null : null;
}

// Coupons with eligible_product_ids taken from the owning campaign's active product links.
// A Matchday coupon whose campaign has no active links keeps its own eligible_product_ids.
export function resolveCouponEligibility(coupons, campaigns, mappings) {
  if (!campaigns || !mappings) return coupons;
  const links = linksByCampaign(mappings);
  return (coupons || []).map(coupon => {
    const c = dataOf(coupon);
    if (!c) return coupon;
    const matchday = /MATCHDAY/i.test(text(c.coupon_type)) || Boolean(refValue(c.campaign_id, 'campaign_id')) || (campaigns || []).some(k => { const ref = refValue(dataOf(k)?.coupon_id, 'coupon_id', 'code'); return ref && (same(ref, refValue(c.coupon_id, 'coupon_id')) || same(ref, text(c.code))); });
    if (!matchday) return coupon;
    const campaign = campaignForCoupon(c, campaigns);
    const g = campaign && links.get(refValue(campaign.campaign_id, 'campaign_id'));
    if (!g || !g.all.length) return coupon;
    const next = { ...c, eligible_product_ids: g.all.join(',') };
    return coupon?.data && typeof coupon.data === 'object' ? { ...coupon, data: next } : next;
  });
}

// Loads campaigns, product links and coupons together. Links or coupons that fail to load come back as null (legacy fallback).
export async function loadNormalized(env, fetchImpl = globalThis.fetch, { needCoupons = true } = {}) {
  const soft = p => p.catch(() => null);
  const [campaigns, mappings, coupons] = await Promise.all([
    fetchView(env, campaignsView(env), fetchImpl),
    soft(fetchView(env, productsLinkView(env), fetchImpl)),
    needCoupons ? soft(fetchView(env, couponsView(env), fetchImpl, { limit: 50 })) : Promise.resolve(null)
  ]);
  return { campaigns, mappings, coupons };
}
