import { ProductCard } from '@/components/ProductCard';
import type { CatalogProduct } from '@/lib/types/product';

export function ProductGrid({
  products,
  className = 'grid',
  rail,
}: {
  products: CatalogProduct[];
  className?: string;
  rail?: boolean;
}) {
  return (
    <div className={className}>
      {products.map((p) => (
        <ProductCard key={p.id} product={p} rail={rail} />
      ))}
    </div>
  );
}