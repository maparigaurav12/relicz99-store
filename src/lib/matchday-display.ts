import { esc, money, priceOf } from '@/lib/format';
import type { CatalogProduct } from '@/lib/types/product';
import type { NormalisedCampaign } from '@/lib/matchday';

export type MatchdayCampaignCard = NormalisedCampaign & { status: string };

const CRESTS = new Set([
  'manchester-united',
  'nottingham-forest',
  'crystal-palace',
  'arsenal',
  'everton',
  'manchester-city',
  'sunderland',
  'aston-villa',
  'liverpool',
  'ipswich',
  'espanyol',
  'fc-barcelona',
  'real-madrid',
  'getafe',
]);

const ALIAS: Record<string, string> = {
  'man-utd': 'manchester-united',
  'man-united': 'manchester-united',
  barcelona: 'fc-barcelona',
  barca: 'fc-barcelona',
  'ipswich-town': 'ipswich',
  'rcd-espanyol': 'espanyol',
  'real-madrid-cf': 'real-madrid',
  'getafe-cf': 'getafe',
  'nottingham-forest-fc': 'nottingham-forest',
  'arsenal-fc': 'arsenal',
  'liverpool-fc': 'liverpool',
};

const COLOURS: Record<string, [string, string]> = {
  'manchester-united': ['#da020e', '#ffe500'],
  'nottingham-forest': ['#dd0000', '#ffffff'],
  'crystal-palace': ['#1b458f', '#c4122e'],
  arsenal: ['#ef0107', '#ffffff'],
  everton: ['#003399', '#ffffff'],
  'manchester-city': ['#6cabdd', '#1c2c5b'],
  sunderland: ['#eb172b', '#ffffff'],
  'aston-villa': ['#670e36', '#95bfe5'],
  liverpool: ['#c8102e', '#00b2a9'],
  ipswich: ['#3a64a3', '#ffffff'],
  espanyol: ['#007fc8', '#ffffff'],
  'fc-barcelona': ['#a50044', '#004d98'],
  'real-madrid': ['#1f2a5c', '#febd11'],
  getafe: ['#005999', '#ffffff'],
};

export const slugify = (s: unknown) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export function crestSlug(team: string, slug?: string) {
  for (const s of [slugify(slug), slugify(team)]) {
    if (!s) continue;
    const k = ALIAS[s] || s;
    if (CRESTS.has(k)) return k;
  }
  return '';
}

const coloursOf = (key: string) => COLOURS[key] || ['#3a3731', '#c39b45'];

const initialsOf = (team: string) =>
  String(team || '')
    .split(/\s+/)
    .filter((w) => !/^(fc|cf|afc|rcd)$/i.test(w))
    .map((w) => w[0])
    .join('')
    .slice(0, 3)
    .toUpperCase() || '?';

export const exeqraId = (p: CatalogProduct) =>
  String(p.productId || 'R99-P' + String(p.id).padStart(3, '0')).toUpperCase();

export const purchasable = (p: CatalogProduct | undefined) =>
  Boolean(p && p.hasPage !== false && !p.soldOut && (p.price ?? 0) > 0);

const sizesOf = (p: CatalogProduct) =>
  (p.sizes || ['S', 'M', 'L', 'XL', 'XXL']).filter((s) => !(p.soldOutSizes || []).includes(s));

export const offerPrice = (price: number, pct: number) => price - Math.round((price * pct) / 100);

export function sideProducts(campaign: MatchdayCampaignCard, side: 'home' | 'away', products: CatalogProduct[]) {
  const ids = (side === 'home' ? campaign.home_product_ids : campaign.away_product_ids) || [];
  const team = side === 'home' ? campaign.home_team : campaign.away_team;
  let list = ids
    .map((id) =>
      products.find(
        (p) => exeqraId(p) === String(id).toUpperCase() || String(p.slug).toUpperCase() === String(id).toUpperCase(),
      ),
    )
    .filter((p): p is CatalogProduct => Boolean(p));
  if (!ids.length && !(side === 'home' ? campaign.away_product_ids : campaign.home_product_ids)?.length) {
    const all = (campaign.product_ids || [])
      .map((id) => products.find((p) => exeqraId(p) === String(id).toUpperCase()))
      .filter((p): p is CatalogProduct => Boolean(p));
    list = all.filter(
      (p) =>
        slugify(p.team) === slugify(team) ||
        Boolean(crestSlug(p.team) && crestSlug(p.team) === crestSlug(team)),
    );
  }
  return list.filter(purchasable);
}

const tz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
};

export const fmtDate = (v: string, opts: Intl.DateTimeFormatOptions) => {
  const t = Date.parse(v);
  if (Number.isNaN(t)) return '';
  const zone = tz();
  return new Intl.DateTimeFormat('en-IN', { ...opts, ...(zone && { timeZone: zone }) }).format(new Date(t));
};

export const kickoffLabel = (v: string) =>
  fmtDate(v, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export const dateLabel = (v: string) => fmtDate(v, { weekday: 'short', day: 'numeric', month: 'short' });

export const zoneLabel = () => {
  try {
    const zone = tz();
    const p = new Intl.DateTimeFormat('en-IN', { timeZoneName: 'short', ...(zone && { timeZone: zone }) })
      .formatToParts(new Date())
      .find((x) => x.type === 'timeZoneName');
    return p ? p.value : '';
  } catch {
    return '';
  }
};

export function countdown(to: string, now: number) {
  let ms = Date.parse(to) - now;
  if (!(ms > 0)) return '';
  const d = Math.floor(ms / 864e5);
  ms %= 864e5;
  const h = Math.floor(ms / 36e5);
  ms %= 36e5;
  const m = Math.floor(ms / 6e4);
  return d ? d + 'd ' + h + 'h' : h ? h + 'h ' + m + 'm' : Math.max(1, m) + 'm';
}

export function crestInitials(team: string, slug?: string, size = '') {
  const key = crestSlug(team, slug);
  const [a, b] = coloursOf(key);
  return { key, a, b, initials: initialsOf(team), size };
}

export function jerseyHref(p: CatalogProduct, c: MatchdayCampaignCard, side: 'home' | 'away', active: boolean) {
  const team = side === 'home' ? c.home_team : c.away_team;
  const teamSlug = crestSlug(team, side === 'home' ? c.home_team_slug : c.away_team_slug) || slugify(team);
  const base = '/' + p.path.replace(/^\//, '');
  if (!active) return base;
  const q = new URLSearchParams({
    campaign: c.slug,
    team: teamSlug,
    ...(c.coupon_code ? { code: c.coupon_code } : {}),
  });
  return base + '?' + q.toString();
}

export function defaultJerseyPrice(p: CatalogProduct) {
  const sizes = sizesOf(p);
  const size = sizes.includes('M') ? 'M' : sizes[0];
  return priceOf(p, size);
}

export { esc, money };