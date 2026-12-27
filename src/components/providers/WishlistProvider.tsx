'use client';

import { loadList, save } from '@/lib/storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

type WishlistContextValue = {
  ids: number[];
  toggle: (id: number) => void;
  has: (id: number) => boolean;
  count: number;
};

const WishlistContext = createContext<WishlistContextValue | null>(null);

function readIds() {
  return loadList('wishlist').filter((x): x is number => Number.isInteger(x));
}

export function WishlistProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<number[]>([]);

  useEffect(() => {
    setIds(readIds());
    const onStorage = () => setIds(readIds());
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const persist = useCallback((next: number[]) => {
    save('wishlist', next);
    setIds(next);
  }, []);

  const toggle = useCallback(
    (id: number) => {
      persist(ids.includes(id) ? ids.filter((x) => x !== id) : [id, ...ids]);
    },
    [ids, persist],
  );

  const value = useMemo(
    () => ({
      ids,
      toggle,
      has: (id: number) => ids.includes(id),
      count: ids.length,
    }),
    [ids, toggle],
  );

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

export function useWishlist() {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error('useWishlist requires WishlistProvider');
  return ctx;
}