'use client';

import { ProductGrid, RECENT_PHOTO_SIZES } from '@/components/ProductGrid';
import { useCatalog } from '@/components/providers/CatalogProvider';
import { noteViewed, viewedIds } from '@/lib/viewed';
import type { CatalogProduct } from '@/lib/types/product';
import { useEffect, useState } from 'react';

export function ProductRecentlyViewed({ product }: { product: CatalogProduct }) {
  const { catalog } = useCatalog();
  const [items, setItems] = useState<CatalogProduct[]>([]);

  useEffect(() => {
    noteViewed(product.id);
    const ids = viewedIds().filter((id) => id !== product.id);
    if (!ids.length || !catalog?.products.length) return;
    const found = ids
      .map((id) => catalog.products.find((p) => p.id === id))
      .filter((p): p is CatalogProduct => Boolean(p))
      .slice(0, 4);
    setItems(found);
  }, [product.id, catalog]);

  if (!items.length) return null;

  return (
    <section className="block recent" aria-labelledby="recent-title">
      <h2 className="big" id="recent-title">
        Recently viewed
      </h2>
      <ProductGrid products={items} className="grid four" photoSizes={RECENT_PHOTO_SIZES} />
    </section>
  );
}