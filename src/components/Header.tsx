'use client';

import {
  IconAccount,
  IconBag,
  IconHeart,
  IconMenu,
  IconSearch,
  IconWhatsApp,
} from '@/components/icons';
import { useAuth } from '@/components/providers/AuthProvider';
import { useCart } from '@/components/providers/CartProvider';
import { useUI } from '@/components/providers/UIProvider';
import { useWishlist } from '@/components/providers/WishlistProvider';
import { waLink } from '@/lib/whatsapp';
import { storeConfig } from '@/lib/store-config';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const nav = [
  { href: '/football/', label: 'Football' },
  { href: '/cricket/', label: 'Cricket' },
  { href: '/matchday-specials/', label: 'Matchday Specials', className: 'nav-matchday' },
  { href: '/jerseys/', label: 'All Jerseys' },
  { href: '/collections/', label: 'Collections' },
];

export function Header() {
  const pathname = usePathname();
  const ui = useUI();
  const cart = useCart();
  const wishlist = useWishlist();
  const { signedIn } = useAuth();
  const wa = storeConfig.whatsappNumber;

  return (
    <header className="top">
      <Link className="brand" href="/" aria-label="Relicz99 home">
        RELICZ<span>99</span>
      </Link>
      <nav className="top-nav" aria-label="Main">
        {nav.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={item.className}
            aria-current={pathname === item.href || pathname?.startsWith(item.href.slice(0, -1)) ? 'page' : undefined}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      <div className="top-actions">
        <button type="button" className="search-open" aria-label="Search" onClick={() => ui.openModal('search')}>
          <IconSearch />
          <span>Search</span>
        </button>
        <a
          className="icon top-chat"
          href={waLink(wa, 'Hi! I have a question about your jerseys.')}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Chat on WhatsApp"
        >
          <IconWhatsApp />
        </a>
        <button
          type="button"
          className="icon top-saved"
          aria-label={'Saved jerseys' + (wishlist.count ? ', ' + wishlist.count : '')}
          onClick={() => ui.openModal('wishlist')}
        >
          <IconHeart />
          <span className="badge" aria-hidden="true">
            {wishlist.count > 99 ? '99+' : wishlist.count || ''}
          </span>
        </button>
        <button
          type="button"
          className="icon top-bag"
          aria-label={'Bag' + (cart.count ? ', ' + cart.count : '')}
          onClick={() => ui.openModal('cart')}
        >
          <IconBag />
          <span className="badge" aria-hidden="true">
            {cart.count > 99 ? '99+' : cart.count || ''}
          </span>
        </button>
        <Link className="icon top-account" href="/account/" aria-label="Account">
          <IconAccount />
          {signedIn ? <span className="account-dot" aria-hidden="true" /> : null}
        </Link>
        <button type="button" className="icon menu-open" aria-label="Menu" onClick={() => ui.openModal('menu')}>
          <IconMenu />
        </button>
      </div>
    </header>
  );
}