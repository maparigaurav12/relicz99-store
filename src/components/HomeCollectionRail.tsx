'use client';

import { IconArrow } from '@/components/icons';
import { ProductCard } from '@/components/ProductCard';
import type { CatalogProduct } from '@/lib/types/product';
import Link from 'next/link';
import { useRef } from 'react';

const RAIL_SIZES = '(min-width:1100px) 25vw, (min-width:700px) 34vw, 68vw';

export function HomeCollectionRail({
  title,
  slug,
  products,
  titleId,
}: {
  title: string;
  slug: string;
  products: CatalogProduct[];
  titleId: string;
}) {
  const railRef = useRef<HTMLDivElement>(null);

  const scrollRail = (dir: number) => {
    const el = railRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
  };

  return (
    <section className="away" data-home-collection={slug} aria-labelledby={titleId}>
      <div className="away-text">
        <h2 className="big" id={titleId} data-collection-heading>
          {title}
        </h2>
        <Link className="more" data-collection-more href={'/collections/?slug=' + encodeURIComponent(slug)}>
          See all {products.length}
          <IconArrow />
        </Link>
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
      <div
        className="rail strip"
        data-collection-rail
        tabIndex={0}
        role="region"
        aria-label={title + ' jerseys, scrolls sideways'}
        ref={railRef}
      >
        {products.map((p) => (
          <ProductCard key={p.id} product={p} rail photoSizes={RAIL_SIZES} />
        ))}
      </div>
    </section>
  );
}