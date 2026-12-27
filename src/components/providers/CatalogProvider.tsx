'use client';

import { loadCatalog, type LoadedCatalog } from '@/lib/exeqra-public';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

type CatalogContextValue = {
  catalog: LoadedCatalog | null;
  loading: boolean;
  error: string;
  refresh: () => void;
};

const CatalogContext = createContext<CatalogContextValue | null>(null);

export function CatalogProvider({ children, initial }: { children: ReactNode; initial?: LoadedCatalog | null }) {
  const [catalog, setCatalog] = useState<LoadedCatalog | null>(initial ?? null);
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (initial && tick === 0) return;
    setLoading(true);
    setError('');
    loadCatalog()
      .then((c) => {
        if (!cancelled) {
          setCatalog(c);
          setLoading(false);
        }
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setError(e.message || 'Catalogue failed to load');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [initial, tick]);

  const value = useMemo(
    () => ({ catalog, loading, error, refresh: () => setTick((t) => t + 1) }),
    [catalog, loading, error],
  );
  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export function useCatalog() {
  const ctx = useContext(CatalogContext);
  if (!ctx) throw new Error('useCatalog requires CatalogProvider');
  return ctx;
}