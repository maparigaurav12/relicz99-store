import type { CatalogProduct } from '@/lib/types/product';

export function productPageTitle(product: CatalogProduct) {
  const name = /jersey/i.test(product.name) ? product.name : product.name + ' Jersey';
  return product.version ? name + ', ' + product.version : name;
}

export function productShareImage(slug: string, fallback?: string) {
  const share = '/assets/products/' + slug + '-share.jpg';
  return fallback || share;
}