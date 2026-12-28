import { ProductCard } from '@/components/ProductCard';
import type { CatalogProduct } from '@/lib/types/product';

const RECENT_PHOTO_SIZES = '(min-width:900px) 25vw, 44vw';

export function ProductGrid({
  products,
  className = 'grid',
  rail,
  photoSizes,
}: {
  products: CatalogProduct[];
  className?: string;
  rail?: boolean;
  photoSizes?: string;
}) {
  return (
    <div className={className}>
      {products.map((p) => (
        <ProductCard key={p.id} product={p} rail={rail} photoSizes={photoSizes} />
      ))}
    </div>
  );
}

export { RECENT_PHOTO_SIZES };