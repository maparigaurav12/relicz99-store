'use client';

import { ProductPhoto } from '@/components/ProductPhoto';
import { Price } from '@/components/Price';
import { IconClose, IconSearch } from '@/components/icons';
import { useCatalog } from '@/components/providers/CatalogProvider';
import { useUI } from '@/components/providers/UIProvider';
import { searchItems } from '@/lib/search';
import { waLink } from '@/lib/whatsapp';
import { storeConfig } from '@/lib/store-config';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

export function SearchModal() {
  const ui = useUI();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { catalog } = useCatalog();
  const [q, setQ] = useState('');
  const router = useRouter();

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (ui.open === 'search') {
      if (!el.open) el.showModal();
    } else if (el.open) el.close();
  }, [ui.open]);

  const results = q.trim() && catalog ? searchItems(catalog.products, q).slice(0, 12) : [];
  const teams = catalog
    ? [...new Set(catalog.products.map((p) => p.team).filter(Boolean))].sort().slice(0, 16)
    : [];

  return (
    <dialog
      id="search"
      className="sheet search"
      aria-label="Search jerseys"
      ref={dialogRef}
      onClose={() => ui.closeModal()}
    >
      <form
        action="/jerseys/"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          router.push('/jerseys/?q=' + encodeURIComponent(q.trim()));
          ui.closeModal();
        }}
      >
        <label className="sr" htmlFor="q">
          Search by team, country or colour
        </label>
        <IconSearch />
        <input
          id="q"
          name="q"
          type="search"
          placeholder="Team, country or colour"
          autoComplete="off"
          enterKeyHint="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button type="button" className="icon" aria-label="Close search" onClick={() => ui.closeModal()}>
          <IconClose />
        </button>
      </form>
      <div className="search-body">
        <p className="search-status" role="status">
          {q.trim() ? results.length + ' jerseys' : 'Type to search the shop'}
        </p>
        <ul className="results">
          {results.map((p) => (
            <li key={p.id}>
              <Link href={'/jerseys/' + p.slug + '/'} onClick={() => ui.closeModal()}>
                <ProductPhoto product={p} size="56px" />
                <span>
                  <strong>{p.name}</strong>
                  <Price product={p} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <div>
          <h2>Teams</h2>
          <div className="chips">
            {teams.map((t) => (
              <Link key={t} href={'/jerseys/?team=' + encodeURIComponent(t)} className="chip" onClick={() => ui.closeModal()}>
                {t}
              </Link>
            ))}
          </div>
        </div>
      </div>
      <p className="search-ask">
        Can’t see your team or kit?{' '}
        <a
          className="link"
          target="_blank"
          rel="noopener noreferrer"
          href={waLink(storeConfig.whatsappNumber, "Hi! I'm looking for a jersey I can't find on your website:\n\nTeam or player: ")}
        >
          Request a jersey on WhatsApp
        </a>
      </p>
    </dialog>
  );
}