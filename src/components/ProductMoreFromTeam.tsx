import { money } from '@/lib/format';
import type { CatalogProduct } from '@/lib/types/product';
import Link from 'next/link';

export function ProductMoreFromTeam({
  product,
  siblings,
}: {
  product: CatalogProduct;
  siblings: CatalogProduct[];
}) {
  if (!siblings.length) return null;
  return (
    <div className="others">
      <p>{product.team ? 'More from ' + product.team : 'More jerseys'}</p>
      <div>
        {siblings.map((p) => (
          <Link key={p.id} href={'/' + p.path.replace(/^\//, '')}>
            {p.image ? (
              <img src={p.image} alt="" width={60} height={75} loading="lazy" decoding="async" />
            ) : (
              <span className="no-photo" role="img" aria-label={p.name}>
                <span>{p.name.slice(0, 2)}</span>
              </span>
            )}
            <span>
              {p.name}
              <small>{money(p.price)}</small>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}