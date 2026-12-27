'use client';

import { ProductPhoto } from '@/components/ProductPhoto';
import { Price, ProductFlag } from '@/components/Price';
import { useCart } from '@/components/providers/CartProvider';
import { useWishlist } from '@/components/providers/WishlistProvider';
import { IconHeart } from '@/components/icons';
import type { CatalogProduct } from '@/lib/types/product';
import Link from 'next/link';

export function ProductCard({ product, rail }: { product: CatalogProduct; rail?: boolean }) {
  const wishlist = useWishlist();
  const saved = wishlist.has(product.id);
  return (
    <article className={rail ? 'card rail-card' : 'card'}>
      <div className="card-photo">
        <Link href={'/jerseys/' + product.slug + '/'} tabIndex={-1} aria-hidden="true">
          <ProductPhoto product={product} />
        </Link>
        <ProductFlag product={product} />
        <button
          type="button"
          className="save"
          aria-pressed={saved}
          aria-label={'Save ' + product.name}
          onClick={() => wishlist.toggle(product.id)}
        >
          <IconHeart />
        </button>
      </div>
      <div className="card-text">
        {product.team ? <p className="card-team">{product.team}</p> : null}
        <h3>
          <Link href={'/jerseys/' + product.slug + '/'}>{product.name}</Link>
        </h3>
        {product.version ? <p className="card-version">{product.version}</p> : null}
        <p className="card-price">
          <Price product={product} />
        </p>
      </div>
    </article>
  );
}

export function QuickAddButton({ product }: { product: CatalogProduct }) {
  const cart = useCart();
  const defaultSize =
    product.sizes?.includes('M') && !product.soldOutSizes?.includes('M')
      ? 'M'
      : product.sizes?.find((s) => !product.soldOutSizes?.includes(s)) || 'M';
  if (product.soldOut) return null;
  return (
    <button
      type="button"
      className="btn btn-line"
      onClick={() => {
        const msg = cart.add(product.id, defaultSize, 1);
        if (msg) alert(msg);
      }}
    >
      Add to bag
    </button>
  );
}