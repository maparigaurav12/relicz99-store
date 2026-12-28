'use client';

import { ProductPhoto } from '@/components/ProductPhoto';
import { IconClose } from '@/components/icons';
import { useCatalog } from '@/components/providers/CatalogProvider';
import { useQuickOrder } from '@/components/providers/QuickOrderProvider';
import { useUI } from '@/components/providers/UIProvider';
import { useWishlist } from '@/components/providers/WishlistProvider';
import { money } from '@/lib/format';
import Link from 'next/link';
import { useEffect, useRef } from 'react';

export function WishlistDrawer() {
  const ui = useUI();
  const wishlist = useWishlist();
  const quick = useQuickOrder();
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
  const hasItems = products.length > 0;

  return (
    <dialog id="wishlist" className="sheet drawer" aria-labelledby="wishlist-title" ref={dialogRef} onClose={() => ui.closeModal()}>
      <div className="drawer-head">
        <h2 id="wishlist-title">Saved jerseys</h2>
        <button type="button" className="icon" aria-label="Close saved jerseys" onClick={() => ui.closeModal()}>
          <IconClose />
        </button>
      </div>
      <div className="drawer-body">
        <p className="drawer-error" role="status" data-saved-status />
        <ul className="lines" data-saved-lines>
          {products.map((p) =>
            p ? (
              <li key={p.id} className="line">
                <Link className="line-photo" href={'/' + p.path} tabIndex={-1} aria-hidden="true">
                  <ProductPhoto product={p} sizes="96px" />
                </Link>
                <div className="line-text">
                  <h3>
                    <Link href={'/' + p.path}>{p.name}</Link>
                  </h3>
                  {p.version ? <p className="card-version">{p.version}</p> : null}
                  <p className="line-price">{money(p.price)}</p>
                  <div className="line-row">
                    {p.soldOut ? (
                      <Link className="link" href={'/' + p.path}>
                        Sold out. Get notified
                      </Link>
                    ) : (
                      <button
                        type="button"
                        className="link"
                        data-quick={p.id}
                        data-href={'/' + p.path}
                        onClick={() => quick.openQuick(p.id, '/' + p.path)}
                      >
                        Choose a size<span className="sr"> for {p.name}</span>
                      </button>
                    )}
                    <button type="button" className="link quiet" data-unsave={p.id} onClick={() => wishlist.toggle(p.id)}>
                      Remove<span className="sr"> {p.name}</span>
                    </button>
                  </div>
                </div>
              </li>
            ) : null,
          )}
        </ul>
        <div className="drawer-empty" data-saved-empty hidden={hasItems}>
          <p className="drawer-title">Nothing saved yet</p>
          <p>Press the heart on a jersey to keep it here. It stays in this browser.</p>
          <div className="ctas">
            <Link className="btn" href="/jerseys/">
              Shop jerseys
            </Link>
          </div>
        </div>
      </div>
    </dialog>
  );
}