'use client';

import { FilterBar } from '@/components/FilterBar';
import { ProductGrid } from '@/components/ProductGrid';
import { IconArrow } from '@/components/icons';
import type { CatalogProduct } from '@/lib/types/product';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo } from 'react';

export function JerseyListingClient({
  products,
  total,
  page,
  limit,
  title,
  intro,
  sport,
  facets,
  sportTabs,
}: {
  products: CatalogProduct[];
  total: number;
  page: number;
  limit: number;
  title: string;
  intro: string;
  sport?: string;
  facets?: { teams: string[]; kits: string[]; seasons: string[]; colours: string[]; prices: number[]; sizes: string[] };
  sportTabs?: { href: string; label: string; active?: boolean }[];
}) {
  const params = useSearchParams();
  const router = useRouter();
  const pages = Math.max(1, Math.ceil(total / limit));

  const emptyText = useMemo(() => {
    const q = params.get('q');
    if (q) return 'Nothing matched “' + q + '”.';
    return 'Try clearing a filter or choose another sport.';
  }, [params]);

  return (
    <>
      <div className="list-top">
        <div className="list-title">
          <nav className="crumbs" aria-label="Breadcrumb">
            <ol>
              <li>
                <Link href="/">Home</Link>
              </li>
              <li>
                <span aria-current="page">{title}</span>
              </li>
            </ol>
          </nav>
          <h1 className="big">{title}</h1>
          <p data-intro>{intro}</p>
        </div>
      </div>
      <FilterBar sportTabs={sportTabs} facets={facets} />
      <div className="list">
        <div className="list-main">
          <div className="status">
            <p role="status">{total} jerseys</p>
          </div>
          {products.length ? <ProductGrid products={products} /> : null}
          {!products.length ? (
            <div className="empty">
              <h2>No jerseys match</h2>
              <p>{emptyText}</p>
              <EmptyClear router={router} />
            </div>
          ) : null}
          {pages > 1 ? (
            <nav className="pager" aria-label="Pages">
              {page > 1 ? (
                <Link href={pageHref(params, page - 1)} className="btn btn-line">
                  Previous
                </Link>
              ) : null}
              <span>
                Page {page} of {pages}
              </span>
              {page < pages ? (
                <Link href={pageHref(params, page + 1)} className="btn btn-line">
                  Next
                </Link>
              ) : null}
            </nav>
          ) : null}
        </div>
      </div>
      <section className="ask request">
        <h2 className="big">Can’t find your jersey?</h2>
        <RequestBlock sport={sport} />
      </section>
    </>
  );
}

function pageHref(params: URLSearchParams, page: number) {
  const next = new URLSearchParams(params.toString());
  next.set('page', String(page));
  return '?' + next.toString();
}

function EmptyClear({ router }: { router: ReturnType<typeof useRouter> }) {
  return (
    <CtaWrap>
      <button type="button" className="btn" onClick={() => router.push('/jerseys/')}>
        Show all jerseys
      </button>
    </CtaWrap>
  );
}

function RequestBlock({ sport }: { sport?: string }) {
  return (
    <CtaWrap>
      <p>Tell us the team, season and size you want and we’ll check if we can get it for you.</p>
      <a className="btn" href={'https://wa.me/917057059903'} target="_blank" rel="noopener noreferrer">
        Request on WhatsApp
        <IconArrow />
      </a>
      {sport ? <span className="sr">Sport: {sport}</span> : null}
    </CtaWrap>
  );
}

function CtaWrap({ children }: { children: React.ReactNode }) {
  return <div>{children}</div>;
}