// Product links come from the "Matchday Campaign Products" join collection and the coupon from the linked "Coupons" record
// (server/src/matchdayRefs.mjs). The older text fields are only a fallback.
import { fetchView, campaignsView, loadNormalized, resolveCampaigns } from './matchdayRefs.mjs';
// Matchday Specials: reads the EXEQRA "Matchday Campaigns" public read view and works out each campaign's status
// from the server's own clock (UTC), so the browser never decides whether an offer is open.
// The view key is configurable: EXEQRA_MATCHDAY_VIEW on the server. While it is empty, GET /api/matchday answers
// { configured: false } with empty lists, and the page shows that matchday campaigns aren't published yet.

export const UPCOMING_LIMIT = 5;
// The live "Public Matchday Campaigns" view. EXEQRA_MATCHDAY_VIEW overrides it.
export const MATCHDAY_VIEW = 'vw_af603cf8cd3005e0';


const text = v => typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
const first = (d, ...keys) => { for (const k of keys) { const v = d[k]; if (v !== undefined && v !== null && v !== '') return v; } return ''; };

// A date without a time is read as that whole day in India (the shop's day): it starts at 00:00 and ends at 23:59:59 IST.
export function moment(v, end = false) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const s = text(v);
  if (!s) return NaN;
  return Date.parse(/^\d{4}-\d\d-\d\d$/.test(s) ? s + (end ? 'T23:59:59.999+05:30' : 'T00:00:00+05:30') : s);
}
const iso = t => Number.isFinite(t) ? new Date(t).toISOString() : '';

export function idList(v) {
  if (Array.isArray(v)) return [...new Set(v.flatMap(x => idList(typeof x === 'object' && x ? first(x, 'product_id', 'id', 'slug') : x)))];
  const s = text(v);
  if (!s) return [];
  if (s.startsWith('[')) { try { return idList(JSON.parse(s)); } catch {} }
  return [...new Set(s.split(/[,;|\n]/).map(x => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean))];
}

const truthy = v => v === true || /^(true|yes|1|cancelled|canceled)$/i.test(text(v));

export const slugify = s => text(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// One EXEQRA record as the page uses it. Field names are read generously, so small naming differences in the collection don't break the page.
export function normaliseCampaign(record) {
  const d = record?.data && typeof record.data === 'object' ? record.data : record;
  if (!d || typeof d !== 'object') return null;
  const home = text(first(d, 'home_team', 'home_team_name', 'team_a', 'home'));
  const away = text(first(d, 'away_team', 'away_team_name', 'team_b', 'away'));
  const title = text(first(d, 'match_title', 'title', 'match_name')) || (home && away ? home + ' vs ' + away : '');
  const kickoff = moment(first(d, 'kickoff_at', 'kickoff', 'kickoff_time', 'scheduled_kickoff', 'match_at'));
  let opens = moment(first(d, 'opens_at', 'campaign_opens_at', 'opens', 'starts_at', 'campaign_start'));
  let closes = moment(first(d, 'closes_at', 'campaign_closes_at', 'closes', 'ends_at', 'campaign_end'), true);
  // Fallbacks follow the campaign rule: opens 5 days before kickoff, closes at the end of the day after the match (India time).
  if (!Number.isFinite(opens) && Number.isFinite(kickoff)) opens = kickoff - 5 * 864e5;
  if (!Number.isFinite(closes) && Number.isFinite(kickoff)) {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(kickoff + 864e5));
    closes = Date.parse(day + 'T23:59:59.999+05:30');
  }
  if (!title || !Number.isFinite(opens) || !Number.isFinite(closes)) return null;
  const campaign_id = text(first(d, 'campaign_id', 'id')) || text(record?._id);
  const slug = slugify(first(d, 'slug', 'campaign_slug', 'anchor')) || slugify(title) || slugify(campaign_id);
  const homeIds = idList(first(d, 'home_product_ids', 'home_products', 'team_a_product_ids'));
  const awayIds = idList(first(d, 'away_product_ids', 'away_products', 'team_b_product_ids'));
  const allIds = idList(first(d, 'product_ids', 'associated_product_ids', 'eligible_product_ids', 'products'));
  const pct = Number(first(d, 'discount_percentage', 'discount_percent', 'discount_value'));
  const cancelled = truthy(d.is_cancelled) || truthy(d.cancelled) || /^(CANCELLED|CANCELED)$/i.test(text(first(d, 'campaign_status', 'status')));
  const active = d.is_active === undefined || d.is_active === null || d.is_active === '' ? true : truthy(d.is_active);
  return {
    campaign_id, slug, match_title: title, home_team: home, away_team: away,
    home_team_slug: slugify(first(d, 'home_team_slug')) || slugify(home),
    away_team_slug: slugify(first(d, 'away_team_slug')) || slugify(away),
    competition: text(first(d, 'competition', 'league')),
    kickoff_at: iso(kickoff), opens_at: iso(opens), closes_at: iso(closes),
    coupon_code: text(first(d, 'coupon_code', 'coupon')).toUpperCase(),
    discount_percentage: pct > 0 && pct <= 100 ? pct : 15,
    home_product_ids: homeIds, away_product_ids: awayIds,
    product_ids: [...new Set([...allIds, ...homeIds, ...awayIds])],
    is_cancelled: cancelled, is_active: active,
    ...(text(d.coupon_id) && { coupon_id: text(d.coupon_id) }),
    ...(d.coupon && typeof d.coupon === 'object' && { coupon: d.coupon }),
    _opens: opens, _closes: closes, _kickoff: Number.isFinite(kickoff) ? kickoff : opens
  };
}

// Status from the server clock. Stored status is never trusted, except an explicit cancellation.
export function statusAt(c, now) {
  if (c.is_cancelled) return 'CANCELLED';
  if (now < c._opens) return 'UPCOMING';
  if (now <= c._closes) return 'ACTIVE';
  return 'CLOSED';
}

const strip = ({ _opens, _closes, _kickoff, is_active, ...c }) => c;

export function organise(records, now = Date.now()) {
  const seen = new Set(), list = [];
  for (const r of records) {
    const c = normaliseCampaign(r);
    if (!c || !c.is_active) continue;
    const key = c.campaign_id || c.slug;
    if (seen.has(key)) continue;
    seen.add(key);
    const status = statusAt(c, now);
    if (status === 'CANCELLED') continue; // cancelled matches are left off the page
    list.push({ ...strip(c), status, _kickoff: c._kickoff });
  }
  const asc = (a, b) => a._kickoff - b._kickoff || a.slug.localeCompare(b.slug);
  const active = list.filter(c => c.status === 'ACTIVE').sort(asc);
  const upcoming = list.filter(c => c.status === 'UPCOMING').sort(asc).slice(0, UPCOMING_LIMIT);
  const closed = list.filter(c => c.status === 'CLOSED').sort((a, b) => -asc(a, b));
  const clean = arr => arr.map(({ _kickoff, ...c }) => c);
  return { server_now: new Date(now).toISOString(), active: clean(active), upcoming: clean(upcoming), closed: clean(closed) };
}

export function matchdayView(env = {}) {
  const base = (env.EXEQRA_BASE_URL?.trim() || 'https://api.exeqra.com').replace(/\/+$/, '').replace(/\/api$/i, '');
  const view = campaignsView(env);
  return { base, view, url: view ? base + '/api/public/views/' + encodeURIComponent(view) + '/query' : '' };
}

export async function fetchCampaigns(env, fetchImpl = globalThis.fetch) {
  return fetchView(env, campaignsView(env), fetchImpl);
}

// Campaigns, product links and coupons fetched in parallel, with each campaign's jerseys and coupon resolved from the references.
export async function fetchResolvedCampaigns(env, fetchImpl = globalThis.fetch) {
  const { campaigns, mappings, coupons } = await loadNormalized(env, fetchImpl);
  return resolveCampaigns(campaigns, mappings, coupons);
}

// Answers GET /api/matchday. Public, read-only, never cached, so statuses always reflect the current server time.
export async function matchdayResponse(request, { env = process.env, fetch = globalThis.fetch, now = Date.now, log = console.error } = {}) {
  const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, allow: 'GET, OPTIONS' } });
  if (request.method !== 'GET') return Response.json({ error: { code: 'method', message: 'Not allowed.' } }, { status: 405, headers });
  const t = now();
  if (!matchdayView(env).view) return Response.json({ configured: false, server_now: new Date(t).toISOString(), active: [], upcoming: [], closed: [] }, { status: 200, headers });
  try {
    const records = await fetchResolvedCampaigns(env, fetch);
    return Response.json({ configured: true, ...organise(records, t) }, { status: 200, headers });
  } catch (e) {
    log('EXEQRA matchday view didn’t answer: ' + (e?.name || 'error'));
    return Response.json({ error: { code: 'unavailable', message: 'Matchday campaigns couldn’t load.' } }, { status: 502, headers });
  }
}
