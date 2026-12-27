'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';

const SORTS: { value: string; label: string }[] = [
  { value: '', label: 'Featured' },
  { value: 'new', label: 'Newest added' },
  { value: 'low', label: 'Price, low to high' },
  { value: 'high', label: 'Price, high to low' },
  { value: 'az', label: 'Name, A to Z' },
];

export function FilterBar({
  sportTabs,
  facets,
}: {
  sportTabs?: { href: string; label: string; active?: boolean }[];
  facets?: { teams: string[]; kits: string[]; seasons: string[]; colours: string[]; prices: number[]; sizes: string[] };
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [sortOpen, setSortOpen] = useState(false);
  const sort = params.get('sort') || '';

  const activeCount = useMemo(() => {
    const keys = ['team', 'kit', 'season', 'colour', 'price', 'size'];
    return keys.reduce((n, k) => n + (params.getAll(k).length ? 1 : 0), 0);
  }, [params]);

  const setSort = (value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set('sort', value);
    else next.delete('sort');
    router.push('?' + next.toString());
    setSortOpen(false);
  };

  return (
  <div className="bar">
    {sportTabs ? (
      <nav className="tabs strip" aria-label="Sport">
        {sportTabs.map((t) => (
          <Link key={t.href} href={t.href} aria-current={t.active ? 'page' : undefined}>
            {t.label}
          </Link>
        ))}
      </nav>
    ) : null}
    <div className="tools">
      <button type="button" className="filter-open" onClick={() => setSortOpen(false)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 7h10M19 7h2M3 17h2M11 17h10" />
          <circle cx="16" cy="7" r="2.6" />
          <circle cx="8" cy="17" r="2.6" />
        </svg>
        Filter
        <span className="picked">{activeCount || ''}</span>
      </button>
      <SortControl sort={sort} open={sortOpen} setOpen={setSortOpen} onPick={setSort} />
    </div>
    <FiltersDialog facets={facets} params={params} router={router} />
  </div>
  );
}

function SortControl({
  sort,
  open,
  setOpen,
  onPick,
}: {
  sort: string;
  open: boolean;
  setOpen: (v: boolean) => void;
  onPick: (v: string) => void;
}) {
  const label = SORTS.find((s) => s.value === sort)?.label || 'Featured';
  return (
    <div className="sort">
      <button type="button" className="sort-open" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>Sort</span>
        <strong>{label}</strong>
      </button>
      {open ? (
        <ul className="sort-menu" role="listbox">
          {SORTS.map((s) => (
            <li key={s.value || 'default'} role="option" aria-selected={sort === s.value}>
              <button type="button" onClick={() => onPick(s.value)}>
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function FiltersDialog({
  facets,
  params,
  router,
}: {
  facets?: { teams: string[]; kits: string[]; seasons: string[]; colours: string[]; prices: number[]; sizes: string[] };
  params: URLSearchParams;
  router: ReturnType<typeof useRouter>;
}) {
  const toggle = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    const all = next.getAll(key);
    if (all.includes(value)) next.delete(key, value);
    else next.append(key, value);
    next.delete('page');
    router.push('?' + next.toString());
  };

  if (!facets) return null;

  return (
    <dialog id="filters" className="filters" aria-label="Filters">
      <FilterFacet title="Team" items={facets.teams} param="team" params={params} onToggle={toggle} />
      <FilterFacet title="Kit" items={facets.kits} param="kit" params={params} onToggle={toggle} />
      <FilterFacet title="Season" items={facets.seasons} param="season" params={params} onToggle={toggle} />
      <FilterFacet title="Colour" items={facets.colours} param="colour" params={params} onToggle={toggle} />
      <FilterFacet title="Size" items={facets.sizes} param="size" params={params} onToggle={toggle} />
    </dialog>
  );
}

function FilterFacet({
  title,
  items,
  param,
  params,
  onToggle,
}: {
  title: string;
  items: string[];
  param: string;
  params: URLSearchParams;
  onToggle: (key: string, value: string) => void;
}) {
  if (!items.length) return null;
  const active = new Set(params.getAll(param));
  return (
    <fieldset>
      <legend>{title}</legend>
      {items.map((item) => (
        <label key={item}>
          <input type="checkbox" checked={active.has(item)} onChange={() => onToggle(param, item)} />
          <span>{item}</span>
        </label>
      ))}
    </fieldset>
  );
}