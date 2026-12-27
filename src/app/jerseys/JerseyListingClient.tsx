'use client';

import { ProductGrid } from '@/components/ProductGrid';
import { IconArrow, IconClose } from '@/components/icons';
import { TEAM_SEARCH_FROM, visibleTeamValues, teamTerms, pluralJerseys, type FilterKey } from '@/lib/listing-facet-logic';
import { money } from '@/lib/format';
import { requestWaHref, requestLabel } from '@/lib/whatsapp';
import { useJerseyListing } from '@/hooks/useJerseyListing';
import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';

export function JerseyListingClient({
  initialTitle,
  breadcrumbLabel,
  pageSport = '',
}: {
  initialTitle: string;
  breadcrumbLabel: string;
  pageSport?: string;
}) {
  const L = useJerseyListing(pageSport);
  const title = L.listTitle || initialTitle;
  const crumb = L.listTitle ? L.listTitle : breadcrumbLabel;
  const filtersRef = useRef<HTMLDialogElement>(null);
  const [sortOpen, setSortOpen] = useState(false);
  const sortBoxRef = useRef<HTMLDivElement>(null);
  const [sortAt, setSortAt] = useState(0);
  const wide = useRef(typeof window !== 'undefined' ? window.matchMedia('(min-width:1000px)') : null);

  const openFilters = useCallback(() => {
    L.setTeamFind('');
    const d = filtersRef.current;
    if (d && !d.open) d.showModal();
  }, [L]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width:1000px)');
    wide.current = mq;
    const onChange = () => {
      if (mq.matches && filtersRef.current?.open) filtersRef.current.close();
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const closeFilters = () => filtersRef.current?.close();

  const sortOptions = L.SORTS.map((s) => ({
    ...s,
    hidden: (s.value === 'low' || s.value === 'high') && !L.priceVaries,
  }));

  const sortLabel = sortOptions.find((s) => s.value === L.sort)?.label || 'Featured';

  const showRequestBand = L.loaded && L.done && L.products.length > 0;
  const showMoreBlock = L.loaded && !L.failed && !L.done && L.products.length > 0;

  if (L.loadError) {
    return (
      <ListShell title={initialTitle} breadcrumb={breadcrumbLabel} intro="" photo="">
        <div className="empty catalog-error" role="alert">
          <h2>Jerseys couldn’t load</h2>
          <p>The jerseys come straight from our store catalogue, which isn’t answering right now. Check your connection and try again.</p>
          <div className="ctas">
            <button type="button" className="btn" onClick={L.retryConnect}>
              Try again
            </button>
          </div>
        </div>
      </ListShell>
    );
  }

  return (
    <>
      <ListShell title={title} breadcrumb={crumb} intro={L.intro} photo={L.listPhoto} introBusy={!L.loaded && !L.failed}>
        <div className="bar">
          <nav className="tabs strip" aria-label="Sport" aria-busy={L.tabCounts.length === 0 || undefined}>
            {L.tabCounts.length === 0 ? (
              <>
                <span className="skel-tab" aria-hidden="true" />
                <span className="skel-tab" aria-hidden="true" />
                <span className="skel-tab" aria-hidden="true" />
                <span className="skel-tab" aria-hidden="true" />
              </>
            ) : (
              L.tabCounts.map((t) => (
                <Link key={t.href} href={t.href} aria-current={t.active ? 'page' : undefined}>
                  {t.label}
                  {t.count != null ? <> <span>{t.count}</span></> : null}
                </Link>
              ))
            )}
          </nav>
          <div className="tools">
            <button type="button" className="filter-open" onClick={openFilters}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 7h10M19 7h2M3 17h2M11 17h10" />
                <circle cx="16" cy="7" r="2.6" />
                <circle cx="8" cy="17" r="2.6" />
              </svg>
              Filter
              <span className="picked">{L.chips.filter((c) => c.key !== 'q').length || ''}</span>
            </button>
            <SortMenu
              open={sortOpen}
              setOpen={setSortOpen}
              boxRef={sortBoxRef}
              label={sortLabel}
              options={sortOptions}
              sort={L.sort}
              at={sortAt}
              setAt={setSortAt}
              onChoose={(v) => {
                L.setSort(v);
                setSortOpen(false);
              }}
            />
          </div>
        </div>

        <div className="list">
          <dialog id="filters" className="filters" aria-label="Filters" ref={filtersRef} onCancel={(e) => e.preventDefault()}>
            <div className="filters-head">
              <h2>Filter</h2>
              <button
                type="button"
                className="link"
                data-clear-all
                hidden={!L.chips.length}
                onClick={() => L.clearAll()}
              >
                Clear all
              </button>
              <button type="button" className="icon" aria-label="Close filters" onClick={closeFilters}>
                <IconClose />
              </button>
            </div>
            <form
              data-filters
              aria-busy={L.connectingFacets || undefined}
              aria-label={L.connectingFacets ? 'Loading filters' : 'Filters'}
              onSubmit={(e) => e.preventDefault()}
            >
              {L.connectingFacets ? (
                <div className="skel-facets" aria-hidden="true">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="skel-facet">
                      <div className="skel-line head" />
                      {[0, 1, 2, 3, 4].map((j) => (
                        <div key={j} className="skel-line opt" />
                      ))}
                    </div>
                  ))}
                </div>
              ) : (
                L.facetData.map((facet) => (
                  <FacetBlock
                    key={facet.key}
                    facet={facet}
                    picked={L.picked[facet.key]}
                    teamFind={facet.key === 'team' ? L.teamFind : ''}
                    setTeamFind={L.setTeamFind}
                    aliases={L.aliases}
                    onToggle={(v) => L.toggleFilter(facet.key, v)}
                    query={L.query}
                  />
                ))
              )}
            </form>
            <div className="filters-foot">
              <button type="button" className="btn btn-line" hidden={!L.chips.length} onClick={() => L.clearAll()}>
                Clear all
              </button>
              <button type="button" className="btn" onClick={closeFilters}>
                Show {L.loaded ? pluralJerseys(L.total) : 'jerseys'}
              </button>
            </div>
          </dialog>

          <div className="list-main">
            <div className="status">
              <p role="status">
                {L.loaded ? pluralJerseys(L.total) : <span className="skel-line skel-count" aria-hidden="true" />}
                {!L.loaded ? <span className="sr">Loading jerseys</span> : null}
              </p>
              <div className="active strip">
                {L.chips.map((c) => (
                  <button
                    key={c.key + c.value}
                    type="button"
                    className="chip"
                    aria-label={'Remove ' + c.label}
                    onClick={() => L.removeChip(c.key, c.value)}
                  >
                    {c.label}
                  </button>
                ))}
                {L.chips.length > 1 ? (
                  <button type="button" className="link clear-chips" onClick={() => L.clearAll()}>
                    Clear all
                  </button>
                ) : null}
              </div>
            </div>

            {L.failed ? (
              <div className="empty catalog-error" role="alert">
                <h2>Jerseys couldn’t load</h2>
                <p>The jerseys come straight from our store catalogue, which isn’t answering right now. Check your connection and try again.</p>
                <div className="ctas">
                  <button type="button" className="btn" onClick={() => void L.apply({})}>
                    Try again
                  </button>
                </div>
              </div>
            ) : null}

            {!L.loaded && !L.failed ? (
              <div className="grid" aria-busy="true">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="skel-card" aria-hidden="true">
                    <div className="skel-photo" />
                    <div className="skel-text">
                      <div className="skel-line tiny" />
                      <div className="skel-line" />
                      <div className="skel-line short" />
                      <div className="skel-line price" />
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
            {L.products.length > 0 ? (
              <ProductGrid products={L.products} className={'grid' + (L.products.length < 3 ? ' pair' : '')} />
            ) : null}

            {L.loaded && !L.failed && L.products.length === 0 ? (
              <div className="empty">
                <h2>No jerseys match</h2>
                <p>{L.emptyText}</p>
                <div className="ctas">
                  <button type="button" className="btn" onClick={() => L.clearAll()}>
                    Show all jerseys
                  </button>
                  <a className="btn btn-line" target="_blank" rel="noopener" href={requestWaHref(L.query, L.requestSport)}>
                    Ask us to find it
                  </a>
                </div>
              </div>
            ) : null}

            <div className="list-more" ref={L.moreRef} hidden={!showMoreBlock && !L.moreFailed}>
              <p className="list-more-status" role="status">
                {L.moreFailed ? 'More jerseys didn’t load.' : L.busy && L.page > 0 ? 'Loading more jerseys…' : ''}
              </p>
              <button
                type="button"
                className="btn btn-line"
                hidden={!L.moreFailed}
                onClick={L.retryMore}
              >
                Try again
              </button>
            </div>
          </div>
        </div>
      </ListShell>

      <section className="ask request" hidden={!showRequestBand}>
        <h2 className="big">Can’t find your jersey?</h2>
        <div>
          <p>Tell us the team, season and size you want and we’ll check if we can get it for you.</p>
          <a
            className="btn"
            target="_blank"
            rel="noopener"
            href={requestWaHref('', L.requestSport)}
            data-sport={L.requestSport}
          >
            Request on WhatsApp
            <IconArrow />
          </a>
        </div>
      </section>
    </>
  );
}

function ListShell({
  title,
  breadcrumb,
  intro,
  photo,
  introBusy,
  children,
}: {
  title: string;
  breadcrumb: string;
  intro: string;
  photo: string;
  introBusy?: boolean;
  children: ReactNode;
}) {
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
                <span aria-current="page">{breadcrumb}</span>
              </li>
            </ol>
          </nav>
          <h1 className="big">{title}</h1>
          <p data-intro aria-busy={introBusy || undefined}>
            {introBusy ? <span className="skel-line" aria-hidden="true" /> : intro}
          </p>
        </div>
        <div className="list-photo" aria-hidden={!photo} hidden={!photo}>
          {photo ? <img src={photo} sizes="(min-width:700px) 30vw, 50vw" alt="" decoding="async" /> : null}
        </div>
      </div>
      {children}
    </>
  );
}

function FacetBlock({
  facet,
  picked,
  teamFind,
  setTeamFind,
  aliases,
  onToggle,
  query,
}: {
  facet: { key: FilterKey; label: string; values: [string | number, number][]; teamSearch: boolean };
  picked: string[];
  teamFind: string;
  setTeamFind: (v: string) => void;
  aliases: Record<string, string[]>;
  onToggle: (v: string) => void;
  query: string;
}) {
  const teamRows =
    facet.key === 'team'
      ? facet.values.map(([v, n]) => ({
          value: String(v),
          terms: teamTerms(String(v), aliases),
          checked: picked.includes(String(v)),
          count: n,
        }))
      : [];
  const visibleTeams =
    facet.key === 'team' ? visibleTeamValues(teamRows, teamFind) : new Set(facet.values.map(([v]) => String(v)));
  const teamListHidden = facet.key === 'team' && facet.teamSearch && visibleTeams.size === 0;

  return (
    <details open data-group={facet.key}>
      <summary>
        {facet.label}
        <span className="picked">
          {picked.length || ''}
          {picked.length ? <span className="sr"> selected</span> : null}
        </span>
      </summary>
      {facet.teamSearch ? (
        <div className="team-find">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m15.5 15.5 5 5" />
          </svg>
          <input
            type="text"
            role="searchbox"
            data-team-find
            aria-label="Search team"
            placeholder="Search team"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="done"
            value={teamFind}
            onChange={(e) => setTeamFind(e.target.value)}
          />
          <button
            type="button"
            className="icon"
            data-team-clear
            aria-label="Clear team search"
            hidden={!teamFind}
            onClick={() => setTeamFind('')}
          >
            <IconClose />
          </button>
        </div>
      ) : null}
      <div className={'opts opts-' + facet.key + (facet.teamSearch ? ' bounded' : '')} hidden={teamListHidden}>
        {facet.values.map(([v, n]) => {
          const val = String(v);
          if (facet.key === 'team' && facet.teamSearch && !visibleTeams.has(val)) return null;
          const label = facet.key === 'price' ? money(Number(v)) : val;
          return (
            <label key={val} data-terms={facet.key === 'team' ? teamTerms(val, aliases) : undefined}>
              <input type="checkbox" name={facet.key} value={val} checked={picked.includes(val)} onChange={() => onToggle(val)} />
              <span>{label}</span>
              <small>{n}</small>
            </label>
          );
        })}
      </div>
      {facet.teamSearch ? (
        <>
          <p className="no-team" role="status">
            {visibleTeams.size === 0 && teamFind ? 'No matching teams' : ''}
          </p>
          <a
            className="link team-ask"
            target="_blank"
            rel="noopener"
            href={requestWaHref(teamFind || query)}
            hidden={visibleTeams.size > 0}
          >
            {requestLabel(teamFind)}
          </a>
        </>
      ) : null}
    </details>
  );
}

function SortMenu({
  open,
  setOpen,
  boxRef,
  label,
  options,
  sort,
  at,
  setAt,
  onChoose,
}: {
  open: boolean;
  setOpen: (v: boolean) => void;
  boxRef: React.RefObject<HTMLDivElement | null>;
  label: string;
  options: { value: string; label: string; hidden: boolean }[];
  sort: string;
  at: number;
  setAt: (i: number) => void;
  onChoose: (v: string) => void;
}) {
  const menuId = useId();
  const visible = options.filter((o) => !o.hidden);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDoc);
    return () => document.removeEventListener('pointerdown', onDoc);
  }, [open, setOpen, boxRef]);

  const point = (i: number) => {
    const n = visible.length;
    const step = ((i - at) % n + n) % n > n / 2 ? -1 : 1;
    let next = (i % n + n) % n;
    for (let k = 0; k < n && options.find((o) => o.value === visible[next]?.value)?.hidden; k++) {
      next = (next + step + n) % n;
    }
    setAt(next);
  };

  return (
    <div className={'sort' + (open ? ' open' : '')} ref={boxRef}>
      <button
        type="button"
        className="sort-open"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8 5v14M4.5 15.5 8 19l3.5-3.5M16 19V5M12.5 8.5 16 5l3.5 3.5" />
        </svg>
        <span>Sort</span>
        <strong>{label}</strong>
        <svg className="chevron" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9.5 6 6 6-6" />
        </svg>
      </button>
      <ul
        className="sort-menu"
        id={menuId}
        role="listbox"
        tabIndex={-1}
        hidden={!open}
        onKeyDown={(e) => {
          const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: visible.length - 1 }[e.key];
          if (to !== undefined) point(to);
          else if (e.key === 'Enter' || e.key === ' ') onChoose(visible[at]?.value ?? '');
          else if (e.key === 'Escape') setOpen(false);
          else return;
          e.preventDefault();
        }}
      >
        {options.map((o) => (
          <li
            key={o.value || 'featured'}
            role="option"
            data-value={o.value}
            aria-selected={sort === o.value}
            hidden={o.hidden}
            className={visible[at]?.value === o.value ? 'at' : ''}
            onClick={() => onChoose(o.value)}
          >
            {o.label}
            <svg className="check" viewBox="0 0 24 24" aria-hidden="true">
              <path d="m4.500 12.500 5 5 10-11" />
            </svg>
          </li>
        ))}
      </ul>
    </div>
  );
}