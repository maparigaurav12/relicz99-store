'use client';

import { useCatalog } from '@/components/providers/CatalogProvider';
import { waLink } from '@/lib/whatsapp';
import { storeConfig } from '@/lib/store-config';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function Footer() {
  const { catalog } = useCatalog();
  const pathname = usePathname();
  const collections = catalog?.collections?.slice(0, 6) || [];

  return (
    <footer className="foot">
      <div className="foot-grid">
        <div className="foot-brand">
          <Link className="brand" href="/">
            RELICZ<span>99</span>
          </Link>
          <p>Player Version football, cricket and Formula 1 jerseys, ordered directly on WhatsApp.</p>
        </div>
        <nav aria-label="Shop">
          <h2>Shop</h2>
          <Link href="/football/">Football</Link>
          <Link href="/cricket/">Cricket</Link>
          <Link href="/matchday-specials/" className="nav-matchday">
            Matchday Specials
          </Link>
          <Link href="/jerseys/" aria-current={pathname?.startsWith('/jerseys') ? 'page' : undefined}>
            All Jerseys
          </Link>
          <Link href="/collections/">Collections</Link>
          {collections.length > 0 ? (
            <div className="foot-collections">
              {collections.map((c) => (
                <Link key={c.slug} href={'/collections/?slug=' + encodeURIComponent(c.slug)}>
                  {c.name}
                </Link>
              ))}
            </div>
          ) : null}
        </nav>
        <nav aria-label="Help">
          <h2>Help</h2>
          <Link href="/help/#ordering">How to order</Link>
          <Link href="/help/#versions-explained">Player vs Fan Version</Link>
          <Link href="/help/#sizing">Sizes</Link>
          <Link href="/help/#delivery">Delivery and returns</Link>
          <Link href="/help/#privacy">Privacy</Link>
          <Link href="/help/#about">About</Link>
          <Link href="/account/">Account</Link>
          <Link href="/account/#orders">My Orders</Link>
        </nav>
        <div>
          <h2>Talk to us</h2>
          <a
            href={waLink(storeConfig.whatsappNumber, 'Hi! I have a question about your jerseys.')}
            target="_blank"
            rel="noopener noreferrer"
          >
            WhatsApp {storeConfig.whatsappDisplay}
          </a>
          <a href="https://www.instagram.com/relicz99goa" target="_blank" rel="noopener noreferrer">
            Instagram @relicz99goa
          </a>
        </div>
      </div>
      {pathname === '/' ? (
        <p className="foot-mark" aria-hidden="true">
          RELICZ<span>99</span>
        </p>
      ) : null}
      <p className="foot-end">© 2026 Relicz99</p>
    </footer>
  );
}