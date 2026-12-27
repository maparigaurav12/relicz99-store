import type { CatalogProduct, LiveProduct } from '@/lib/types/product';

export function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c],
  );
}

export const money = (amount: number | undefined) =>
  '₹' + Number(amount ?? 0).toLocaleString('en-IN');

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

export const priceOf = (p: LiveProduct | CatalogProduct, size?: string): number => {
  const sized = size ? p.sizePrices?.[size] : undefined;
  return sized ?? p.price ?? 0;
};

export const onSale = (p: LiveProduct) =>
  Boolean(p.compareAtPrice && p.price && p.compareAtPrice > p.price);