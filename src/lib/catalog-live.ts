import { money } from '@/lib/format';
import { storeConfig } from '@/lib/store-config';
import type { CatalogProduct } from '@/lib/types/product';

const SPORT_PAGES = new Set(storeConfig.categories.map((c) => c.slug));

export function sportHref(slug: string): string {
  return SPORT_PAGES.has(slug) ? '/' + slug + '/' : '/jerseys/?sport=' + encodeURIComponent(slug);
}

export function inCollection(products: CatalogProduct[], slug: string): CatalogProduct[] {
  return products
    .filter((p) => p.collections?.some((c) => c.slug === slug))
    .sort((a, b) => {
      const ao = a.collections.find((c) => c.slug === slug)?.order ?? 1e6;
      const bo = b.collections.find((c) => c.slug === slug)?.order ?? 1e6;
      return ao - bo || a.displayOrder - b.displayOrder;
    });
}

export type LiveCategory = { id: string; name: string; slug: string; label?: string; image?: string; parent?: string };

export function topCategories(categories: LiveCategory[]): LiveCategory[] {
  return categories.filter((c) => !c.parent);
}

export function inCategory(products: CatalogProduct[], cat: LiveCategory): CatalogProduct[] {
  return products.filter(
    (p) => p.categoryIds.includes(cat.id) || p.category === cat.name || p.sport === cat.name,
  );
}

export function pluralJerseys(n: number): string {
  return n + (n === 1 ? ' jersey' : ' jerseys');
}

export function priceFrom(items: CatalogProduct[]): string {
  const prices = items.map((p) => p.price).filter((n): n is number => typeof n === 'number' && n > 0);
  if (!prices.length) return '';
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  return (lo === hi ? '' : 'from ') + money(lo);
}

export function heroLineup(products: CatalogProduct[]): CatalogProduct[] {
  const featured = inCollection(products, 'featured');
  return (featured.length ? featured : products).slice(0, 5);
}

export function indiaSectionTitle(count: number): string {
  const word = ({ 2: 'two', 3: 'three', 4: 'four', 5: 'five' } as Record<number, string>)[count] || 'every';
  const formats =
    count > 1 && count < 6 ? ' formats' : ' format' + (count > 1 ? 's' : '');
  return 'One India, ' + word + formats;
}

export function indiaBackIndex(items: CatalogProduct[]): number {
  const test = items.findIndex((p) => /^test$/i.test(p.kit));
  return test >= 0 ? test : 0;
}

export function collectionJerseyCount(products: CatalogProduct[], collectionId: string): number {
  return products.filter((p) => p.collections.some((c) => c.id === collectionId)).length;
}