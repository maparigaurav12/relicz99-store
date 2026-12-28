'use client';

import { useCatalog } from '@/components/providers/CatalogProvider';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

type QuickOrderContextValue = {
  openQuick: (productId: number, fallbackHref: string) => void;
  closeQuick: () => void;
  activeId: number | null;
  fallbackHref: string;
};

const QuickOrderContext = createContext<QuickOrderContextValue | null>(null);

export function QuickOrderProvider({ children }: { children: ReactNode }) {
  const { catalog } = useCatalog();
  const [activeId, setActiveId] = useState<number | null>(null);
  const [fallbackHref, setFallbackHref] = useState('');

  const closeQuick = useCallback(() => {
    setActiveId(null);
    setFallbackHref('');
  }, []);

  const openQuick = useCallback(
    (productId: number, href: string) => {
      const p = catalog?.products.find((x) => x.id === productId);
      if (!p || p.soldOut) {
        window.location.href = href;
        return;
      }
      setFallbackHref(href);
      setActiveId(productId);
    },
    [catalog],
  );

  const value = useMemo(
    () => ({ openQuick, closeQuick, activeId, fallbackHref }),
    [openQuick, closeQuick, activeId, fallbackHref],
  );

  return <QuickOrderContext.Provider value={value}>{children}</QuickOrderContext.Provider>;
}

export function useQuickOrder() {
  const ctx = useContext(QuickOrderContext);
  if (!ctx) throw new Error('useQuickOrder requires QuickOrderProvider');
  return ctx;
}