'use client';

import { IconArrow, IconHeart } from '@/components/icons';
import { ProductPhoto } from '@/components/ProductPhoto';
import { Price, ProductFlag } from '@/components/Price';
import { useCart } from '@/components/providers/CartProvider';
import { useGuestCheckout } from '@/components/providers/GuestCheckoutProvider';
import { useQuickOrder } from '@/components/providers/QuickOrderProvider';
import { useWishlist } from '@/components/providers/WishlistProvider';
import { money } from '@/lib/format';
import { storeConfig } from '@/lib/store-config';
import type { CatalogProduct } from '@/lib/types/product';
import { waLink } from '@/lib/whatsapp';
import Link from 'next/link';
import { useState } from 'react';

const DEFAULT_PHOTO_SIZES = '(min-width:1000px) 26vw, (min-width:700px) 33vw, 50vw';

function openSizeAttr(product: CatalogProduct) {
  if (product.soldOut) return '';
  const sizes = product.sizes || storeConfig.sizes;
  return sizes.filter((s) => !(product.soldOutSizes || []).includes(s)).join('|');
}

function cardInterestWa(product: CatalogProduct) {
  return waLink(
    storeConfig.whatsappNumber,
    product.soldOut
      ? 'Hi! Please tell me when this jersey is back in stock:\n\nProduct: ' + product.name + '\nSize: '
      : "Hi! I'm interested in ordering:\n\nProduct: " +
          product.name +
          '\nPrice: ' +
          money(product.price ?? 0) +
          '\nSize: ',
  );
}

export function ProductCard({
  product,
  rail,
  photoSizes = DEFAULT_PHOTO_SIZES,
  extra,
}: {
  product: CatalogProduct;
  rail?: boolean;
  photoSizes?: string;
  extra?: boolean;
}) {
  const wishlist = useWishlist();
  const quick = useQuickOrder();
  const checkout = useGuestCheckout();
  const saved = wishlist.has(product.id);
  const linked = product.hasPage !== false && !extra;
  const [busy, setBusy] = useState(false);
  const rawPath = product.path || 'jerseys/' + product.slug + '/';
  const href = rawPath.startsWith('/') ? rawPath : '/' + rawPath;
  const orderLabel = product.soldOut ? (linked ? 'View jersey' : 'Ask us') : 'Order now';

  return (
    <article
      className={
        (rail ? 'card rail-card' : 'card') +
        (product.soldOut ? ' is-out' : '') +
        (extra ? ' is-extra' : '')
      }
      data-id={product.id}
      data-team={product.team || ''}
      data-kit={product.kit || ''}
      data-season={product.season || ''}
      data-colour={product.colour || ''}
      data-price={product.price}
      data-size={openSizeAttr(product)}
      data-name={product.name}
      data-terms={product.terms || product.name}
    >
      <div className="card-photo">
        <ProductPhoto product={product} sizes={photoSizes} />
        <ProductFlag product={product} />
        {linked ? (
          <button
            type="button"
            className="save"
            aria-pressed={saved}
            aria-label={'Save ' + product.name}
            onClick={() => wishlist.toggle(product.id)}
          >
            <IconHeart />
          </button>
        ) : null}
      </div>
      <div className="card-text">
        {product.version ? <p className="card-version">{product.version}</p> : null}
        <h3>
          {linked ? <Link href={href}>{product.name}</Link> : product.name}
        </h3>
        {product.colour ? <p className="card-meta">{product.colour}</p> : null}
      </div>
      <div className="card-buy">
        <p className="card-price">
          <Price product={product} />
        </p>
        {linked ? (
          <button
            type="button"
            className="card-order"
            data-quick={product.id}
            data-href={href}
            aria-busy={busy || undefined}
            onClick={() => {
              setBusy(true);
              try {
                quick.openQuick(product.id, href);
              } finally {
                setBusy(false);
              }
            }}
          >
            <span>
              {orderLabel}
              <span className="sr">, {product.name}</span>
            </span>
            <IconArrow />
          </button>
        ) : (
          <a
            className="card-order"
            target="_blank"
            rel="noopener noreferrer"
            href={cardInterestWa(product)}
            onClick={(e) => {
              if (product.soldOut) return;
              const enquiry = {
                lines: [{ product, size: '', quantity: 1 }],
                whatsappMessage:
                  "Hi! I'm interested in ordering:\n\nProduct: " +
                  product.name +
                  '\nPrice: ' +
                  money(product.price ?? 0) +
                  '\nSize: ',
                sourceUrl: product.url,
              };
              checkout.startOrder(e, {
                href: cardInterestWa(product),
                enquiry,
              });
            }}
          >
            {orderLabel}
            <span className="sr">, {product.name}</span>
          </a>
        )}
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