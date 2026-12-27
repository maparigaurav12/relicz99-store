import { money } from '@/lib/format';
import { normalise, searchItems } from '@/lib/search';
import type { CatalogProduct } from '@/lib/types/product';

export const FILTER_KEYS = ['team', 'kit', 'season', 'colour', 'price', 'size'] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];

export const TEAM_SEARCH_FROM = 6;

const coloursOf = (c: CatalogProduct) =>
  (c.colour || '')
    .split(' and ')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => x[0].toUpperCase() + x.slice(1));

const tally = (values: string[] | number[]) =>
  [...values.reduce((m, v) => m.set(v, (m.get(v) || 0) + 1), new Map<string | number, number>())];

const byName = (a: [unknown, number], b: [unknown, number]) => String(a[0]).localeCompare(String(b[0]));

const kitOf = (c: CatalogProduct) => c.kit || (c.category === 'Football' ? 'Home' : '');

export type ScopeProduct = CatalogProduct & { sizeStr: string };

export function facetValues(
  key: FilterKey,
  scope: ScopeProduct[],
  sizes: string[],
): [string | number, number][] {
  if (key === 'team') return tally(scope.map((c) => c.team).filter(Boolean) as string[]).sort(byName) as [string, number][];
  if (key === 'kit') return tally(scope.map(kitOf).filter(Boolean) as string[]).sort(byName) as [string, number][];
  if (key === 'season') {
    const all = tally(scope.map((c) => c.season).filter(Boolean) as string[]);
    return (all.length > 1 ? all.sort((a, b) => String(b[0]).localeCompare(String(a[0]))) : []) as [string, number][];
  }
  if (key === 'colour') return tally(scope.flatMap(coloursOf)).sort(byName) as [string, number][];
  if (key === 'price') return tally(scope.map((c) => c.price).filter(Boolean) as number[]).sort((a, b) => (a[0] as number) - (b[0] as number)) as [number, number][];
  if (key === 'size') return sizes.map((s) => [s, scope.filter((c) => c.sizeStr.split('|').includes(s)).length]) as [string, number][];
  return [];
}

export const FACETS: [FilterKey, string][] = [
  ['team', 'Team'],
  ['kit', 'Kit'],
  ['season', 'Season'],
  ['colour', 'Colour'],
  ['price', 'Price'],
  ['size', 'Size'],
];

export function teamTerms(name: string, aliases: Record<string, string[]>) {
  return normalise([name, ...(aliases[name] || [])].join(' '));
}

export function formatFacetLabel(key: FilterKey, value: string | number) {
  return key === 'price' ? money(Number(value)) : String(value);
}

export function pluralJerseys(n: number) {
  return n + (n === 1 ? ' jersey' : ' jerseys');
}

export type PickedFilters = Record<FilterKey, string[]>;

export function pickedFromForm(checked: { name: string; value: string }[]): PickedFilters {
  const picked = Object.fromEntries(FILTER_KEYS.map((k) => [k, [] as string[]])) as PickedFilters;
  checked.forEach((i) => {
    if ((FILTER_KEYS as readonly string[]).includes(i.name)) picked[i.name as FilterKey].push(i.value);
  });
  return picked;
}

export type TeamRow = { value: string; terms: string; checked: boolean; count: number; hidden?: boolean };

export function visibleTeamValues(rows: TeamRow[], text: string): Set<string> {
  const searchable = rows.map((r) => ({ terms: r.terms, value: r.value }));
  const q = normalise(text.trim());
  if (!q) return text.trim() ? new Set() : new Set(rows.map((r) => r.value));
  const matchItems = searchable.map((s) => ({ terms: s.terms, value: s.value }));
  const hits = new Set([
    ...matchItems.filter((t) => t.terms.includes(q)).map((t) => t.value),
    ...searchItems(matchItems, q).map((t) => t.value),
  ]);
  return hits;
}

export function openSizes(p: CatalogProduct, all: string[]) {
  return p.soldOut ? '' : (p.sizes || all).filter((s) => !(p.soldOutSizes || []).includes(s)).join('|');
}