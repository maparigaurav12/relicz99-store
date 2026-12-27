import {
  fetchView,
  campaignsView,
  loadNormalized,
  resolveCampaigns,
} from '@/lib/matchday-refs';

export const UPCOMING_LIMIT = 5;
export const MATCHDAY_VIEW = 'vw_af603cf8cd3005e0';

const text = (v: unknown) =>
  typeof v === 'string'
    ? v.trim()
    : typeof v === 'number' && Number.isFinite(v)
      ? String(v)
      : '';

const first = (d: Record<string, unknown>, ...keys: string[]) => {
  for (const k of keys) {
    const v = d[k];
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return '';
};

export function moment(v: unknown, end = false): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const s = text(v);
  if (!s) return NaN;
  return Date.parse(
    /^\d{4}-\d\d-\d\d$/.test(s)
      ? s + (end ? 'T23:59:59.999+05:30' : 'T00:00:00+05:30')
      : s,
  );
}
const iso = (t: number) => (Number.isFinite(t) ? new Date(t).toISOString() : '');

export function idList(v: unknown): string[] {
  if (Array.isArray(v)) {
    return [
      ...new Set(
        v.flatMap((x) =>
          idList(typeof x === 'object' && x ? first(x as Record<string, unknown>, 'product_id', 'id', 'slug') : x),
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

const truthy = (v: unknown) => v === true || /^(true|yes|1|cancelled|canceled)$/i.test(text(v));

export const slugify = (s: unknown) =>
  text(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export type NormalisedCampaign = {
  campaign_id: string;
  slug: string;
  match_title: string;
  home_team: string;
  away_team: string;
  home_team_slug: string;
  away_team_slug: string;
  competition: string;
  kickoff_at: string;
  opens_at: string;
  closes_at: string;
  coupon_code: string;
  discount_percentage: number;
  home_product_ids: string[];
  away_product_ids: string[];
  product_ids: string[];
  is_cancelled: boolean;
  is_active: boolean;
  coupon_id?: string;
  coupon?: Record<string, unknown>;
  _opens: number;
  _closes: number;
  _kickoff: number;
};

export function normaliseCampaign(record: unknown): NormalisedCampaign | null {
  const d =
    record &&
    typeof record === 'object' &&
    (record as { data?: unknown }).data &&
    typeof (record as { data: unknown }).data === 'object'
      ? (record as { data: Record<string, unknown> }).data
      : (record as Record<string, unknown>);
  if (!d || typeof d !== 'object') return null;
  const home = text(first(d, 'home_team', 'home_team_name', 'team_a', 'home'));
  const away = text(first(d, 'away_team', 'away_team_name', 'team_b', 'away'));
  const title =
    text(first(d, 'match_title', 'title', 'match_name')) || (home && away ? home + ' vs ' + away : '');
  const kickoff = moment(
    first(d, 'kickoff_at', 'kickoff', 'kickoff_time', 'scheduled_kickoff', 'match_at'),
  );
  let opens = moment(first(d, 'opens_at', 'campaign_opens_at', 'opens', 'starts_at', 'campaign_start'));
  let closes = moment(
    first(d, 'closes_at', 'campaign_closes_at', 'closes', 'ends_at', 'campaign_end'),
    true,
  );
  if (!Number.isFinite(opens) && Number.isFinite(kickoff)) opens = kickoff - 5 * 864e5;
  if (!Number.isFinite(closes) && Number.isFinite(kickoff)) {
    const day = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(kickoff + 864e5));
    closes = Date.parse(day + 'T23:59:59.999+05:30');
  }
  if (!title || !Number.isFinite(opens) || !Number.isFinite(closes)) return null;
  const campaign_id =
    text(first(d, 'campaign_id', 'id')) || text((record as { _id?: unknown })?._id);
  const slug =
    slugify(first(d, 'slug', 'campaign_slug', 'anchor')) || slugify(title) || slugify(campaign_id);
  const homeIds = idList(first(d, 'home_product_ids', 'home_products', 'team_a_product_ids'));
  const awayIds = idList(first(d, 'away_product_ids', 'away_products', 'team_b_product_ids'));
  const allIds = idList(
    first(d, 'product_ids', 'associated_product_ids', 'eligible_product_ids', 'products'),
  );
  const pct = Number(first(d, 'discount_percentage', 'discount_percent', 'discount_value'));
  const cancelled =
    truthy(d.is_cancelled) ||
    truthy(d.cancelled) ||
    /^(CANCELLED|CANCELED)$/i.test(text(first(d, 'campaign_status', 'status')));
  const active =
    d.is_active === undefined || d.is_active === null || d.is_active === ''
      ? true
      : truthy(d.is_active);
  return {
    campaign_id,
    slug,
    match_title: title,
    home_team: home,
    away_team: away,
    home_team_slug: slugify(first(d, 'home_team_slug')) || slugify(home),
    away_team_slug: slugify(first(d, 'away_team_slug')) || slugify(away),
    competition: text(first(d, 'competition', 'league')),
    kickoff_at: iso(kickoff),
    opens_at: iso(opens),
    closes_at: iso(closes),
    coupon_code: text(first(d, 'coupon_code', 'coupon')).toUpperCase(),
    discount_percentage: pct > 0 && pct <= 100 ? pct : 15,
    home_product_ids: homeIds,
    away_product_ids: awayIds,
    product_ids: [...new Set([...allIds, ...homeIds, ...awayIds])],
    is_cancelled: cancelled,
    is_active: active,
    ...(text(d.coupon_id) ? { coupon_id: text(d.coupon_id) } : {}),
    ...(d.coupon && typeof d.coupon === 'object' && !Array.isArray(d.coupon)
      ? { coupon: d.coupon as Record<string, unknown> }
      : {}),
    _opens: opens,
    _closes: closes,
    _kickoff: Number.isFinite(kickoff) ? kickoff : opens,
  };
}

export function statusAt(c: Pick<NormalisedCampaign, 'is_cancelled' | '_opens' | '_closes'>, now: number) {
  if (c.is_cancelled) return 'CANCELLED';
  if (now < c._opens) return 'UPCOMING';
  if (now <= c._closes) return 'ACTIVE';
  return 'CLOSED';
}

const strip = ({
  _opens,
  _closes,
  _kickoff,
  is_active: _isActive,
  ...c
}: NormalisedCampaign & { status?: string }) => c;

export function organise(records: unknown[], now = Date.now()) {
  const seen = new Set<string>();
  const list: (NormalisedCampaign & { status: string })[] = [];
  for (const r of records) {
    const c = normaliseCampaign(r);
    if (!c || !c.is_active) continue;
    const key = c.campaign_id || c.slug;
    if (seen.has(key)) continue;
    seen.add(key);
    const status = statusAt(c, now);
    if (status === 'CANCELLED') continue;
    list.push({ ...c, status, _kickoff: c._kickoff });
  }
  const asc = (a: { _kickoff: number; slug: string }, b: { _kickoff: number; slug: string }) =>
    a._kickoff - b._kickoff || a.slug.localeCompare(b.slug);
  const active = list.filter((c) => c.status === 'ACTIVE').sort(asc);
  const upcoming = list.filter((c) => c.status === 'UPCOMING').sort(asc).slice(0, UPCOMING_LIMIT);
  const closed = list.filter((c) => c.status === 'CLOSED').sort((a, b) => -asc(a, b));
  const clean = <T extends { _kickoff?: number }>(arr: T[]) =>
    arr.map(({ _kickoff, ...c }) => c as Omit<T, '_kickoff'>);
  return {
    server_now: new Date(now).toISOString(),
    active: clean(active),
    upcoming: clean(upcoming),
    closed: clean(closed),
  };
}

export function matchdayView(env: NodeJS.ProcessEnv | Record<string, string | undefined> = {}) {
  const base = (env.EXEQRA_BASE_URL?.trim() || 'https://api.exeqra.com')
    .replace(/\/+$/, '')
    .replace(/\/api$/i, '');
  const view = campaignsView(env);
  return { base, view, url: view ? base + '/api/public/views/' + encodeURIComponent(view) + '/query' : '' };
}

export async function fetchCampaigns(
  env: NodeJS.ProcessEnv | Record<string, string | undefined>,
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  return fetchView(env, campaignsView(env), fetchImpl);
}

export async function fetchResolvedCampaigns(
  env: NodeJS.ProcessEnv | Record<string, string | undefined>,
  fetchImpl: typeof fetch = globalThis.fetch,
) {
  const { campaigns, mappings, coupons } = await loadNormalized(env, fetchImpl);
  return resolveCampaigns(campaigns, mappings, coupons);
}

export async function matchdayResponse(
  request: Request,
  {
    env = process.env,
    fetch: fetchImpl = globalThis.fetch,
    now = Date.now,
    log = console.error,
  }: {
    env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
    fetch?: typeof fetch;
    now?: () => number;
    log?: (msg: string) => void;
  } = {},
) {
  const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...headers, allow: 'GET, OPTIONS' } });
  }
  if (request.method !== 'GET') {
    return Response.json({ error: { code: 'method', message: 'Not allowed.' } }, { status: 405, headers });
  }
  const t = now();
  if (!matchdayView(env).view) {
    return Response.json(
      { configured: false, server_now: new Date(t).toISOString(), active: [], upcoming: [], closed: [] },
      { status: 200, headers },
    );
  }
  try {
    const records = await fetchResolvedCampaigns(env, fetchImpl);
    return Response.json({ configured: true, ...organise(records, t) }, { status: 200, headers });
  } catch (e) {
    log('EXEQRA matchday view didn’t answer: ' + ((e as Error)?.name || 'error'));
    return Response.json(
      { error: { code: 'unavailable', message: 'Matchday campaigns couldn’t load.' } },
      { status: 502, headers },
    );
  }
}