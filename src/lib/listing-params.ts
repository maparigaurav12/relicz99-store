import type { ListingFilters } from '@/lib/exeqra-public';

export function parseListingSearchParams(
  searchParams: Record<string, string | string[] | undefined>,
  sport?: string,
): { filters: ListingFilters; q: string; sort: string; page: number } {
  const all = (key: string) => {
    const v = searchParams[key];
    if (!v) return [];
    return Array.isArray(v) ? v : [v];
  };
  const page = Math.max(1, Number(searchParams.page) || 1);
  return {
    filters: {
      sport,
      teams: all('team'),
      kits: all('kit'),
      seasons: all('season'),
      colours: all('colour'),
      prices: all('price').map(Number).filter((n) => n > 0),
      sizes: all('size'),
    },
    q: String(searchParams.q || ''),
    sort: String(searchParams.sort || ''),
    page,
  };
}

export function facetSets(products: { team?: string; kit?: string; season?: string; colour?: string; price?: number; sizes?: string[] }[]) {
  const uniq = (vals: (string | undefined)[]) => [...new Set(vals.filter(Boolean) as string[])].sort();
  const prices = [...new Set(products.map((p) => p.price).filter((n): n is number => Boolean(n && n > 0)))].sort((a, b) => a - b);
  const sizes = [...new Set(products.flatMap((p) => p.sizes || []))].sort();
  return {
    teams: uniq(products.map((p) => p.team)),
    kits: uniq(products.map((p) => p.kit)),
    seasons: uniq(products.map((p) => p.season)),
    colours: uniq(products.map((p) => p.colour)),
    prices,
    sizes,
  };
}