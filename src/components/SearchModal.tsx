'use client';

import { ProductPhoto } from '@/components/ProductPhoto';
import { IconClose, IconSearch } from '@/components/icons';
import { useCatalog } from '@/components/providers/CatalogProvider';
import { useUI } from '@/components/providers/UIProvider';
import * as analytics from '@/lib/analytics';
import { money, priceOf } from '@/lib/format';
import { queryListing } from '@/lib/exeqra-public';
import { transitionTo } from '@/lib/page-transition';
import type { CatalogProduct } from '@/lib/types/product';
import { requestLabel, requestWaHref } from '@/lib/whatsapp';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';

const SEARCH_DELAY = 200;
const SEARCH_SHOW = 6;

export function SearchModal() {
  const ui = useUI();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { catalog } = useCatalog();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<CatalogProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const router = useRouter();

  const runRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const abortRef = useRef<AbortController | undefined>(undefined);

  const trimmed = q.trim();

  const teams = useMemo(
    () =>
      catalog
        ? [...new Set(catalog.products.map((p) => p.team).filter(Boolean))].sort()
        : [],
    [catalog],
  );

  const teamsHidden = Boolean(trimmed) && (busy || total > 0 || loadError);
  const askHref = requestWaHref(trimmed);
  const askLabel = requestLabel(trimmed);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (ui.open === 'search') {
      if (!el.open) el.showModal();
      inputRef.current?.focus();
    } else if (el.open) el.close();
  }, [ui.open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/') return;
      const target = e.target;
      if (target instanceof Element && target.matches('input, textarea, select')) return;
      if (document.querySelector('dialog[open]')) return;
      e.preventDefault();
      ui.openModal('search');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [ui]);

  useEffect(() => {
    if (ui.open !== 'search') {
      clearTimeout(timerRef.current);
      abortRef.current?.abort();
      return;
    }

    clearTimeout(timerRef.current);
    abortRef.current?.abort();
    const mine = ++runRef.current;
    setLoadError(false);

    if (!trimmed) {
      setResults([]);
      setTotal(0);
      setStatus('');
      setBusy(false);
      return;
    }

    setBusy(true);
    setStatus('Searching…');

    timerRef.current = setTimeout(() => {
      const control = new AbortController();
      abortRef.current = control;
      void (async () => {
        try {
          const found = await queryListing({ q: trimmed, limit: 20 }, { signal: control.signal });
          if (mine !== runRef.current || q.trim() !== trimmed) return;
          const list = found.products;
          const tot = Math.max(found.total || 0, list.length);
          setResults(list);
          setTotal(tot);
          setBusy(false);
          setStatus(
            tot
              ? tot + (tot === 1 ? ' jersey' : ' jerseys')
              : 'We don’t list a jersey for “' + trimmed + '”.',
          );
        } catch {
          if (mine !== runRef.current || control.signal.aborted) return;
          setResults([]);
          setTotal(0);
          setBusy(false);
          setLoadError(true);
          setStatus('Suggestions couldn’t load. Press Enter to search anyway.');
        }
      })();
    }, SEARCH_DELAY);

    return () => {
      clearTimeout(timerRef.current);
      abortRef.current?.abort();
    };
  }, [q, trimmed, ui.open]);

  return (
    <dialog
      id="search"
      className="sheet search"
      aria-label="Search jerseys"
      ref={dialogRef}
      onClose={() => {
        clearTimeout(timerRef.current);
        abortRef.current?.abort();
        ui.closeModal();
      }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        const dialog = dialogRef.current;
        if (!dialog) return;
        const links = [...dialog.querySelectorAll<HTMLAnchorElement>('.results a')];
        const stops = [inputRef.current, ...links].filter((el): el is HTMLInputElement | HTMLAnchorElement => Boolean(el));
        const i = stops.indexOf(document.activeElement as HTMLInputElement | HTMLAnchorElement);
        const next = stops[i + (e.key === 'ArrowDown' ? 1 : -1)];
        if (i > -1 && next) {
          e.preventDefault();
          next.focus();
        }
      }}
    >
      <form
        action="/jerseys/"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          analytics.search(q);
          transitionTo('/jerseys/?q=' + encodeURIComponent(trimmed), router.push);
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
          placeholder="Search by team, country or colour"
          autoComplete="off"
          enterKeyHint="search"
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button type="button" className="icon" aria-label="Close search" onClick={() => ui.closeModal()}>
          <IconClose />
        </button>
      </form>
      <div className="search-body">
        <p className="search-status" role="status">
          {status}
        </p>
        <ul className="results" aria-busy={busy || undefined}>
          {results.slice(0, SEARCH_SHOW).map((p) => (
            <li key={p.id}>
              <Link href={'/jerseys/' + p.slug + '/'} onClick={() => ui.closeModal()}>
                <ProductPhoto product={p} size="64px" />
                <span>
                  {p.name}
                  <small>{p.category}</small>
                </span>
                <strong>{money(priceOf(p, 'M'))}</strong>
              </Link>
            </li>
          ))}
          {trimmed && total > SEARCH_SHOW ? (
            <li>
              <Link
                className="all"
                href={'/jerseys/?q=' + encodeURIComponent(trimmed)}
                onClick={() => ui.closeModal()}
              >
                {'See all ' + total + ' results'}
              </Link>
            </li>
          ) : null}
        </ul>
        <div hidden={teamsHidden || undefined}>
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
        <a className="link" target="_blank" rel="noopener noreferrer" href={askHref}>
          {askLabel}
        </a>
      </p>
    </dialog>
  );
}