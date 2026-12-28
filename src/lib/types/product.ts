export type ProductStockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export type VariantBySize = {
  variantId: string;
  sku: string;
  color: string;
};

export type ProductMedia = {
  src: string;
  thumb: string;
  alt: string;
  primary: boolean;
  video: boolean;
};

export type ProductCollectionRef = {
  slug: string;
  id: string;
  order: number;
};

export type CatalogProductFlags = {
  featured: boolean;
  bestSeller: boolean;
  newArrival: boolean;
  trending: boolean;
};

/** Shape returned by `toProduct` (live card / merge source). */
export type LiveProduct = {
  slug: string;
  productId?: string;
  name: string;
  sport?: string;
  color?: string;
  variantsBySize?: Record<string, VariantBySize>;
  price?: number;
  compareAtPrice?: number;
  image: string;
  sizes?: string[];
  soldOut?: boolean;
  soldOutSizes?: string[];
  lowSizes?: string[];
  sizePrices?: Record<string, number>;
  stockStatus?: ProductStockStatus;
  live?: boolean;
  awaitingLive?: boolean;
  priceUnavailable?: boolean;
};

/** Full catalogue jersey shape from `catalogProduct`. */
export interface CatalogProduct extends LiveProduct {
  id: number;
  team: string;
  category: string;
  season: string;
  kit: string;
  colour: string;
  version: string;
  description: string;
  shortDescription: string;
  sku: string;
  path: string;
  url: string;
  media: ProductMedia[];
  hasPage: boolean;
  categoryIds: string[];
  collections: ProductCollectionRef[];
  displayOrder: number;
  createdAt: string;
  flags: CatalogProductFlags;
  terms: string;
}