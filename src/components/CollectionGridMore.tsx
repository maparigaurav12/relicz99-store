'use client';

import { ProductCard } from '@/components/ProductCard';
import { loadMoreCollectionProducts } from '@/app/collections/actions';
import type { CatalogProduct } from '@/lib/types/product';
import { useCallback, useEffect, useRef, useState } from 'react';

const PHOTO_SIZES = '(min-width:900px) 25vw, 50vw';
const PAGE = 20;

export function CollectionGridMore({
  slug,
  initialProducts,
  initialTotal,
  initialPage,
}: {
  slug: string;
  initialProducts: CatalogProduct[];
  initialTotal: number;
  initialPage: number;
}) {
  const [products, setProducts] = useState(initialProducts);
  const [page, setPage] = useState(initialPage);
  const [total, setTotal] = useState(initialTotal);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const seen = useRef(new Set(initialProducts.map((p) => p.slug)));

  const done = page * PAGE >= total || products.length >= total;

  const loadNext = useCallback(async () => {
    if (busy || done || failed) return;
    setBusy(true);
    setFailed(false);
    try {
      const res = await loadMoreCollectionProducts(slug, page + 1);
      if (res.notFound) {
        setFailed(true);
        return;
      }
      const fresh = res.products.filter((p) => !seen.current.has(p.slug) && seen.current.add(p.slug));
      setProducts((prev) => [...prev, ...fresh]);
      setPage(res.page ?? page + 1);
      setTotal(res.total ?? total);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, [busy, done, failed, page, slug, total]);

  useEffect(() => {
    const el = moreRef.current;
    if (!el || done) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !failed) void loadNext();
      },
      { rootMargin: '600px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [done, failed, loadNext]);

  const waiting = !done && products.length > 0;

  return (
    <>
      <div className="grid four" data-collection-grid>
        {products.map((p) => (
          <ProductCard key={p.slug} product={p} photoSizes={PHOTO_SIZES} />
        ))}
      </div>
      <div
        className={'list-more' + (busy && page > 0 && !failed ? ' is-loading' : '')}
        data-list-more
        ref={moreRef}
        hidden={!waiting && !failed}
      >
        <p className="list-more-status" role="status" data-more-status>
          {failed ? 'More jerseys didn’t load.' : busy && page > 0 ? 'Loading more jerseys…' : ''}
        </p>
        <button
          type="button"
          className="btn btn-line"
          data-load-more
          hidden={!failed && !(waiting && !busy)}
          onClick={() => {
            setFailed(false);
            void loadNext();
          }}
        >
          {failed ? 'Try again' : 'Load more jerseys'}
        </button>
      </div>
    </>
  );
}