'use client';

import { ProductPhoto } from '@/components/ProductPhoto';
import { IconClose } from '@/components/icons';
import { useCatalog } from '@/components/providers/CatalogProvider';
import { useUI } from '@/components/providers/UIProvider';
import { useWishlist } from '@/components/providers/WishlistProvider';
import { money } from '@/lib/format';
import Link from 'next/link';
import { useEffect, useRef } from 'react';

export function WishlistDrawer() {
  const ui = useUI();
  const wishlist = useWishlist();
  const { catalog } = useCatalog();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (ui.open === 'wishlist') {
      if (!el.open) el.showModal();
    } else if (el.open) el.close();
  }, [ui.open]);

  const products = wishlist.ids
    .map((id) => catalog?.products.find((p) => p.id === id))
    .filter(Boolean);

  return (
    <dialog id="wishlist" className="sheet drawer" aria-labelledby="wishlist-title" ref={dialogRef} onClose={() => ui.closeModal()}>
      <div className="drawer-head">
        <h2 id="wishlist-title">Saved jerseys</h2>
        <button type="button" className="icon" aria-label="Close saved jerseys" onClick={() => ui.closeModal()}>
          <IconClose />
        </button>
      </div>
      <div className="drawer-body">
        <ul className="lines">
          {products.map((p) =>
            p ? (
              <li key={p.id} className="line">
                <Link className="line-photo" href={'/jerseys/' + p.slug + '/'} tabIndex={-1} aria-hidden="true">
                  <ProductPhoto product={p} size="96px" />
                </Link>
                <div className="line-text">
                  <h3>
                    <Link href={'/jerseys/' + p.slug + '/'}>{p.name}</Link>
                  </h3>
                  {p.version ? <p className="card-version">{p.version}</p> : null}
                  <p className="line-price">{money(p.price)}</p>
                  <WishlistRow productId={p.id} slug={p.slug} soldOut={p.soldOut} name={p.name} />
                </div>
              </li>
            ) : null,
          )}
        </ul>
        {!products.length ? (
          <div className="drawer-empty">
            <p className="drawer-title">Nothing saved yet</p>
            <p>Press the heart on a jersey to keep it here. It stays in this browser.</p>
            <div className="ctas">
              <Link className="btn" href="/jerseys/">
                Shop jerseys
              </Link>
            </div>
          </div>
        ) : null}
      </div>
    </dialog>
  );
}

function WishlistRow({
  productId,
  slug,
  soldOut,
  name,
}: {
  productId: number;
  slug: string;
  soldOut?: boolean;
  name: string;
}) {
  const wishlist = useWishlist();
  return (
    <div className="line-row">
      {soldOut ? (
        <Link className="link" href={'/jerseys/' + slug + '/'}>
          Sold out. Get notified
        </Link>
      ) : (
        <Link className="link" href={'/jerseys/' + slug + '/'}>
          Choose a size
        </Link>
      )}
      <button type="button" className="link quiet" onClick={() => wishlist.toggle(productId)}>
        Remove<span className="sr"> {name}</span>
      </button>
    </div>
  );
}