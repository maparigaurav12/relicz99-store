import { money, onSale } from '@/lib/format';
import type { LiveProduct } from '@/lib/types/product';

export function Price({ product }: { product: LiveProduct }) {
  const sale = onSale(product);
  return (
    <span className="price">
      {sale ? <span className="sr">Now </span> : null}
      {money(product.price)}
      {sale && product.compareAtPrice ? (
        <>
          {' '}
          <s>
            <span className="sr">was </span>
            {money(product.compareAtPrice)}
          </s>{' '}
          <span className="off">
            {Math.round((1 - (product.price || 0) / product.compareAtPrice) * 100)}% off
          </span>
        </>
      ) : null}
    </span>
  );
}

export function ProductFlag({ product }: { product: LiveProduct }) {
  if (product.soldOut) return <span className="flag">Sold out</span>;
  if (onSale(product)) return <span className="flag">Sale</span>;
  if (product.stockStatus === 'low_stock') return <span className="flag">Low stock</span>;
  return null;
}