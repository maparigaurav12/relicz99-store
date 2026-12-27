'use client';

import {
  FACETS,
  FILTER_KEYS,
  TEAM_SEARCH_FROM,
  facetValues,
  openSizes,
  pickedFromForm,
  pluralJerseys,
  teamTerms,
  type FilterKey,
  type ScopeProduct,
} from '@/lib/listing-facet-logic';
import {
  countListing,
  getStoreConfig,
  listingContext,
  listingFacets,
  queryListing,
  type ListingFilters,
} from '@/lib/exeqra-public';
import { money } from '@/lib/format';
import { storeConfig } from '@/lib/store-config';
import type { CatalogProduct } from '@/lib/types/product';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const PAGE = 20;
const SORTS = [
  { value: '', label: 'Featured' },
  { value: 'new', label: 'Newest added' },
  { value: 'low', label: 'Price, low to high' },
  { value: 'high', label: 'Price, high to low' },
  { value: 'az', label: 'Name, A to Z' },
] as const;

const SPORT_PAGES = new Set(['football', 'cricket', 'formula-1']);

type Category = { id: string; name: string; slug: string; label: string; image: string; parent: string };

function readUrl(sportParam: string) {
  const q = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const checked: { name: string; value: string }[] = [];
  FILTER_KEYS.forEach((k) => q.getAll(k).forEach((v) => checked.push({ name: k, value: v })));
  return {
    query: (q.get('q') || '').trim(),
    sort: q.get('sort') || '',
    checked,
    sportParam: sportParam || (q.get('sport') || '').trim(),
  };
}

function writeUrl(query: string, sort: string, picked: Record<FilterKey, string[]>, sportParam: string) {
  const q = new URLSearchParams();
  if (query) q.set('q', query);
  FILTER_KEYS.forEach((k) => picked[k].forEach((v) => q.append(k, v)));
  if (sort) q.set('sort', sort);
  if (sportParam) q.set('sport', sportParam);
  const s = q.toString();
  const path = window.location.pathname;
  window.history.replaceState(window.history.state, '', path + (s ? '?' + s : ''));
}

export function useJerseyListing(pageSport: string) {
  const [connecting, setConnecting] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [scope, setScope] = useState<ScopeProduct[]>([]);
  const [storeSizes, setStoreSizes] = useState(storeConfig.sizes);
  const [facetSizes, setFacetSizes] = useState<string[]>(storeConfig.sizes);
  const [categories, setCategories] = useState<Category[]>([]);
  const [sportCat, setSportCat] = useState<Category | null>(null);
  const [sportName, setSportName] = useState<string | undefined>(undefined);
  const [scopeReady, setScopeReady] = useState(false);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('');
  const [picked, setPicked] = useState(() => Object.fromEntries(FILTER_KEYS.map((k) => [k, [] as string[]])) as Record<FilterKey, string[]>);
  const [sportParam, setSportParam] = useState('');
  const [teamFind, setTeamFind] = useState('');
  const [tabCounts, setTabCounts] = useState<{ href: string; label: string; count: number | null; active: boolean }[]>([]);
  const [listTitle, setListTitle] = useState('');
  const [intro, setIntro] = useState('');
  const [listPhoto, setListPhoto] = useState('');
  const [requestSport, setRequestSport] = useState('');
  const turnRef = useRef(0);
  const moreRef = useRef<HTMLDivElement>(null);

  const aliases = storeConfig.teamAliases || {};
  const wanted = pageSport || sportParam;

  const priceVaries = useMemo(() => new Set(scope.map((p) => p.price)).size > 1, [scope]);

  const filtersNow = useCallback((): ListingFilters => {
    return {
      sport: sportName,
      teams: picked.team,
      kits: picked.kit,
      seasons: picked.season,
      colours: picked.colour,
      prices: picked.price.map(Number).filter((n) => n > 0),
      sizes: picked.size,
    };
  }, [sportName, picked]);

  const facetData = useMemo(() => {
    return FACETS.map(([key, label]) => {
      const values = facetValues(key, scope, facetSizes);
      const checkedAny = picked[key].length;
      if (!values.length || (key === 'price' && values.length < 2 && !checkedAny)) return null;
      return { key, label, values, teamSearch: key === 'team' && values.length >= TEAM_SEARCH_FROM };
    }).filter(Boolean) as { key: FilterKey; label: string; values: [string | number, number][]; teamSearch: boolean }[];
  }, [scope, facetSizes, picked]);

  const rememberList = useCallback(() => {
    try {
      sessionStorage.setItem('last-list', window.location.href);
    } catch {
      /* ignore */
    }
  }, []);

  const drawIntro = useCallback(
    (items: ScopeProduct[], cat: Category | null) => {
      const teams = [...new Set(items.map((p) => p.team).filter(Boolean))];
      const prices = items.map((p) => p.price).filter((n): n is number => typeof n === 'number' && n > 0);
      const lo = prices.length ? Math.min(...prices) : 0;
      const hi = prices.length ? Math.max(...prices) : 0;
      const price =
        !items.length || !prices.length ? '' : lo === hi ? money(lo) : money(lo) + ' to ' + money(hi);
      const sizes = storeConfig.sizes || [];
      const parts = [
        pluralJerseys(items.length) + (teams.length ? ' from ' + teams.length + (teams.length === 1 ? ' team' : ' teams') : ''),
      ];
      if (price) parts.push(price + ' each');
      if (sizes.length) parts.push('in sizes ' + sizes[0] + (sizes.length > 1 ? ' to ' + sizes.at(-1) : ''));
      setIntro(items.length ? parts.join(', ') + '.' : 'No jerseys are listed here right now.');
      if (cat?.image) setListPhoto(cat.image);
    },
    [],
  );

  const drawTabs = useCallback(
    async (ctx: Awaited<ReturnType<typeof listingContext>>, scopeTotal: number, current: Category | null) => {
      const tops = ctx.categories.filter((c) => !c.parent);
      const counts = await Promise.all([
        current || sportParam ? countListing({}).catch(() => null) : scopeTotal,
        ...tops.map((c) =>
          current?.id === c.id ? scopeTotal : countListing({ sport: c.name }).catch(() => null),
        ),
      ]);
      const rows: { href: string; label: string; count: number | null; active: boolean }[] = [
        { href: '/jerseys/', label: 'All', count: counts[0], active: !current },
        ...tops.map((c, i) => {
          const href = SPORT_PAGES.has(c.slug) ? '/' + c.slug + '/' : '/jerseys/?sport=' + encodeURIComponent(c.slug);
          return { href, label: c.label || c.name, count: counts[i + 1], active: current?.id === c.id };
        }),
      ];
      setTabCounts(rows);
    },
    [sportParam],
  );

  const fetchPage = useCallback(
    async (n: number, mine: number) => {
      const res = await queryListing({ filters: filtersNow(), q: query, sort, page: n, limit: PAGE }, { retry: true });
      if (mine !== turnRef.current) return false;
      setProducts((prev) => {
        const seen = new Set(prev.map((p) => p.slug));
        return [...prev, ...res.products.filter((p) => !seen.has(p.slug))];
      });
      setPage(n);
      setTotal(res.total);
      setDone(res.received < PAGE || n * PAGE >= res.total);
      return true;
    },
    [filtersNow, query, sort],
  );

  const reload = useCallback(async () => {
    if (!scopeReady) return;
    const mine = ++turnRef.current;
    setBusy(true);
    setFailed(false);
    setMoreFailed(false);
    setDone(false);
    setPage(0);
    setProducts([]);
    setLoaded(false);
    try {
      if (sportName !== '__none__') await fetchPage(1, mine);
      else {
        setTotal(0);
        setDone(true);
      }
    } catch {
      if (mine !== turnRef.current) return;
      setBusy(false);
      setFailed(true);
      setLoaded(true);
      return;
    }
    if (mine !== turnRef.current) return;
    setBusy(false);
    setLoaded(true);
  }, [scopeReady, sportName, fetchPage]);

  const apply = useCallback(
    (next: { query?: string; sort?: string; picked?: Record<FilterKey, string[]> }) => {
      const q = next.query !== undefined ? next.query : query;
      const o = next.sort !== undefined ? next.sort : sort;
      const p = next.picked !== undefined ? next.picked : picked;
      setQuery(q);
      setSort(o);
      setPicked(p);
      writeUrl(q, o, p, pageSport ? '' : sportParam);
      rememberList();
    },
    [query, sort, picked, pageSport, sportParam, rememberList],
  );

  const loadMore = useCallback(async () => {
    if (!loaded || done || busy || failed || moreFailed) return;
    setBusy(true);
    const mine = turnRef.current;
    try {
      await fetchPage(page + 1, mine);
    } catch {
      if (mine === turnRef.current) setMoreFailed(true);
    }
    if (mine !== turnRef.current) return;
    setBusy(false);
  }, [loaded, done, busy, failed, moreFailed, page, fetchPage]);

  const clearAll = useCallback(() => {
    const empty = Object.fromEntries(FILTER_KEYS.map((k) => [k, [] as string[]])) as Record<FilterKey, string[]>;
    apply({ query: '', picked: empty });
  }, [apply]);

  const toggleFilter = useCallback(
    (key: FilterKey, value: string) => {
      const next = { ...picked, [key]: picked[key].includes(value) ? picked[key].filter((v) => v !== value) : [...picked[key], value] };
      apply({ picked: next });
    },
    [picked, apply],
  );

  const removeChip = useCallback(
    (key: string, value: string) => {
      if (key === 'q') apply({ query: '' });
      else if ((FILTER_KEYS as readonly string[]).includes(key)) {
        const k = key as FilterKey;
        apply({ picked: { ...picked, [k]: picked[k].filter((v) => v !== value) } });
      }
    },
    [apply, picked],
  );

  useEffect(() => {
    let cancelled = false;
    async function connect() {
      setConnecting(true);
      setLoadError(false);
      try {
        const ctx = await listingContext();
        if (cancelled) return;
        setCategories(ctx.categories);
        const url = readUrl(pageSport);
        setSportParam(url.sportParam);
        const cat = url.sportParam
          ? ctx.categories.find(
              (c) => c.slug === url.sportParam || c.name.toLowerCase() === url.sportParam.toLowerCase(),
            ) || null
          : pageSport
            ? ctx.categories.find((c) => c.slug === pageSport || c.name.toLowerCase() === pageSport.toLowerCase()) || null
            : null;
        const name = wanted ? (cat ? cat.name : '__none__') : undefined;
        setSportCat(cat);
        setSportName(name);
        const facets =
          name === '__none__' ? { products: [] as CatalogProduct[], total: 0 } : await listingFacets({ sport: name });
        if (cancelled) return;
        const cfg = getStoreConfig();
        const sizes = cfg.sizes || storeConfig.sizes;
        setStoreSizes(sizes);
        const scoped: ScopeProduct[] = facets.products.map((p) => ({
          ...p,
          sizeStr: openSizes(p, sizes),
        }));
        setScope(scoped);
        const allSizes = [...new Set([...sizes, ...scoped.flatMap((c) => c.sizeStr.split('|').filter(Boolean))])];
        setFacetSizes(allSizes);
        if (!pageSport && url.sportParam && cat) {
          const title = (cat.label || cat.name) + ' jerseys';
          setListTitle(title);
          setRequestSport(cat.name);
        }
        setQuery(url.query);
        setSort(url.sort);
        setPicked(pickedFromForm(url.checked));
        drawIntro(scoped, cat);
        await drawTabs(ctx, facets.total, wanted ? cat : null);
        setScopeReady(true);
        setConnecting(false);
      } catch {
        if (!cancelled) {
          setLoadError(true);
          setConnecting(false);
        }
      }
    }
    void connect();
    return () => {
      cancelled = true;
    };
  }, [pageSport, wanted, drawIntro, drawTabs]);

  useEffect(() => {
    if (!scopeReady) return;
    void reload();
  }, [scopeReady, query, sort, picked, sportName, reload]);

  useEffect(() => {
    const onPop = () => {
      const url = readUrl(pageSport);
      setSportParam(url.sportParam);
      setQuery(url.query);
      setSort(url.sort);
      setPicked(pickedFromForm(url.checked));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [pageSport]);

  useEffect(() => {
    if (scopeReady && !connecting) {
      writeUrl(query, sort, picked, pageSport ? '' : sportParam);
      rememberList();
    }
  }, [scopeReady, connecting, query, sort, picked, pageSport, sportParam, rememberList]);

  useEffect(() => {
    if (!priceVaries && (sort === 'low' || sort === 'high')) setSort('');
  }, [priceVaries, sort]);

  useEffect(() => {
    const el = moreRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !moreFailed) void loadMore();
      },
      { rootMargin: '600px 0px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [loadMore, moreFailed]);

  useEffect(() => {
    const onPageshow = () => rememberList();
    window.addEventListener('pageshow', onPageshow);
    return () => window.removeEventListener('pageshow', onPageshow);
  }, [rememberList]);

  const chips = useMemo(() => {
    const rows: { key: string; value: string; label: string }[] = [];
    if (query) rows.push({ key: 'q', value: query, label: 'Search: ' + query });
    FILTER_KEYS.forEach((k) =>
      picked[k].forEach((v) =>
        rows.push({ key: k, value: v, label: k === 'price' ? '₹' + Number(v).toLocaleString('en-IN') : v }),
      ),
    );
    return rows;
  }, [query, picked]);

  const emptyText = useMemo(() => {
    const filters = chips.filter((c) => c.key !== 'q').length;
    if (query)
      return (
        'We don’t list anything for “' +
        query +
        '”' +
        (filters ? ' with these filters.' : ' yet. We may still be able to find it for you.')
      );
    return 'Remove a filter to see more jerseys.';
  }, [query, chips]);

  return {
    connecting,
    loadError,
    loaded,
    failed,
    busy,
    done,
    moreFailed,
    page,
    products,
    total,
    scope,
    facetData,
    tabCounts,
    listTitle,
    intro,
    listPhoto,
    requestSport,
    query,
    sort,
    picked,
    teamFind,
    setTeamFind,
    chips,
    emptyText,
    priceVaries,
    SORTS,
    moreRef,
    loadMore,
    clearAll,
    toggleFilter,
    removeChip,
    apply,
    setSort: (v: string) => apply({ sort: v }),
    retryConnect: () => window.location.reload(),
    retryMore: () => {
      setMoreFailed(false);
      void loadMore();
    },
    storeSizes,
    aliases,
    sportCat,
    connectingFacets: connecting,
  };
}