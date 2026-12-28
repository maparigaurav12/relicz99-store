'use client';

import { ProductCard } from '@/components/ProductCard';
import { useCatalog } from '@/components/providers/CatalogProvider';
import type { CatalogProduct } from '@/lib/types/product';
import { useEffect, useMemo, useRef, useState } from 'react';

export function HomePicks() {
  const { catalog } = useCatalog();
  const railRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState(0);

  const groups = useMemo(() => {
    if (!catalog) return [];
    const seen = new Set<string>();
    return (
      [
        ['Best sellers', 'bestSeller'],
        ['New in', 'newArrival'],
        ['Featured', 'featured'],
      ] as const
    )
      .map(([label, flag]) => {
        const items = catalog.products.filter(
          (p) => p.flags[flag as keyof CatalogProduct['flags']] && !seen.has(p.slug) && seen.add(p.slug),
        );
        return [label, items] as [string, CatalogProduct[]];
      })
      .filter(([, items]) => items.length);
  }, [catalog]);

  useEffect(() => {
    if (tab >= groups.length) setTab(0);
  }, [groups.length, tab]);

  if (!groups.length) return null;

  const items = groups[tab]?.[1] || [];

  const scrollRail = (dir: number) => {
    const el = railRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
  };

  return (
    <section className="picks" aria-label="Picked for you to browse">
      <div className="head">
        <div className="pick-tabs" role="group" aria-label="Choose a list">
          {groups.map(([label], i) => (
            <button key={label} type="button" aria-pressed={i === tab} onClick={() => setTab(i)}>
              {label}
            </button>
          ))}
        </div>
        <div className="rail-nav">
          <button type="button" className="icon" data-rail="-1" aria-label="Previous jerseys" onClick={() => scrollRail(-1)}>
            <svg className="arrow" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 12h15M13 6l6 6-6 6" />
            </svg>
          </button>
          <button type="button" className="icon" data-rail="1" aria-label="Next jerseys" onClick={() => scrollRail(1)}>
            <svg className="arrow" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 12h15M13 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
      <div className="rail strip" tabIndex={0} role="region" aria-label="Jerseys, scrolls sideways" ref={railRef}>
        {items.map((p) => (
          <ProductCard key={p.id} product={p} rail />
        ))}
      </div>
    </section>
  );
}

export function HomePrices() {
  const { catalog } = useCatalog();
  if (!catalog) return null;
  const bySport = (name: string) => {
    const prices = catalog.products.filter((p) => p.sport === name).map((p) => p.price).filter((n): n is number => typeof n === 'number' && n > 0);
    return prices.length ? Math.min(...prices) : null;
  };
  const football = bySport('Football');
  const cricket = bySport('Cricket');
  const f1 = bySport('Formula 1');
  const fmt = (n: number | null, fallback: number) =>
    n != null ? '₹' + n.toLocaleString('en-IN') : '₹' + fallback.toLocaleString('en-IN');
  return (
  <>
    Football jerseys are <span data-prices="Football">{fmt(football, 1199)}</span>. Cricket jerseys are{' '}
    <span data-prices="Cricket">{fmt(cricket, 1199)}</span>. Formula 1 jerseys are{' '}
    <span data-prices="Formula 1">{fmt(f1, 1999)}</span>.
  </>
  );
}
