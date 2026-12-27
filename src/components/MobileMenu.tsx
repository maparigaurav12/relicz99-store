'use client';

import { IconClose, IconWhatsApp } from '@/components/icons';
import { useCatalog } from '@/components/providers/CatalogProvider';
import { useCart } from '@/components/providers/CartProvider';
import { useUI } from '@/components/providers/UIProvider';
import { useWishlist } from '@/components/providers/WishlistProvider';
import { waLink } from '@/lib/whatsapp';
import { storeConfig } from '@/lib/store-config';
import Link from 'next/link';
import { useEffect, useRef } from 'react';

export function MobileMenu() {
  const ui = useUI();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { catalog } = useCatalog();
  const cart = useCart();
  const wishlist = useWishlist();
  const teams = catalog
    ? [...new Set(catalog.products.filter((p) => p.sport === 'Football').map((p) => p.team))].filter(Boolean).sort()
    : [];

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (ui.open === 'menu') {
      if (!el.open) el.showModal();
    } else if (el.open) el.close();
  }, [ui.open]);

  return (
    <dialog id="menu" className="sheet menu" aria-label="Menu" ref={dialogRef} onClose={() => ui.closeModal()}>
      <div className="sheet-head">
        <span className="brand">
          RELICZ<span>99</span>
        </span>
        <button type="button" className="icon" aria-label="Close menu" onClick={() => ui.closeModal()}>
          <IconClose />
        </button>
      </div>
      <div className="menu-body">
        <nav aria-label="Mobile">
          <Link href="/football/" onClick={() => ui.closeModal()}>
            Football
          </Link>
          <Link href="/cricket/" onClick={() => ui.closeModal()}>
            Cricket
          </Link>
          <Link href="/matchday-specials/" className="nav-matchday" onClick={() => ui.closeModal()}>
            Matchday Specials
          </Link>
          <Link href="/jerseys/" onClick={() => ui.closeModal()}>
            All Jerseys
          </Link>
          <Link href="/collections/" onClick={() => ui.closeModal()}>
            Collections
          </Link>
        </nav>
        <h2>Teams</h2>
        <div className="chips strip">
          {teams.map((t) => (
            <Link key={t} href={'/jerseys/?team=' + encodeURIComponent(t)} className="chip" onClick={() => ui.closeModal()}>
              {t}
            </Link>
          ))}
        </div>
        <ul className="menu-help">
          <li>
            <button type="button" onClick={() => ui.openModal('wishlist')}>
              Saved jerseys<span className="badge">{wishlist.count || ''}</span>
            </button>
          </li>
          <li>
            <button type="button" onClick={() => ui.openModal('cart')}>
              Bag<span className="badge">{cart.count || ''}</span>
            </button>
          </li>
          <li>
            <Link href="/account/">Account</Link>
          </li>
          <li>
            <Link href="/account/#orders">My Orders</Link>
          </li>
          <li>
            <Link href="/help/#ordering">How to order</Link>
          </li>
          <li>
            <button type="button" onClick={() => ui.openModal('versions')}>
              Player vs Fan Version
            </button>
          </li>
          <li>
            <button type="button" onClick={() => ui.openModal('sizeGuide')}>
              Size guide
            </button>
          </li>
          <li>
            <Link href="/help/#delivery">Delivery and returns</Link>
          </li>
          <li>
            <a href="https://www.instagram.com/relicz99goa" target="_blank" rel="noopener noreferrer">
              Instagram @relicz99goa
            </a>
          </li>
        </ul>
      </div>
      <div className="menu-foot">
        <a
          className="btn btn-full"
          href={waLink(storeConfig.whatsappNumber, 'Hi! I have a question about your jerseys.')}
          target="_blank"
          rel="noopener noreferrer"
        >
          <IconWhatsApp />
          Chat on WhatsApp
        </a>
      </div>
    </dialog>
  );
}