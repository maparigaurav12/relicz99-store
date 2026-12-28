'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

export type UIModal = 'cart' | 'wishlist' | 'search' | 'menu' | 'sizeGuide' | 'versions' | 'coupons';

type UIContextValue = {
  open: UIModal | null;
  openModal: (name: UIModal) => void;
  closeModal: () => void;
  toggleModal: (name: UIModal) => void;
};

const UIContext = createContext<UIContextValue | null>(null);

export function UIProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<UIModal | null>(null);
  const openRef = useRef<UIModal | null>(null);
  const underRef = useRef<UIModal | null>(null);

  const set = useCallback((name: UIModal | null) => {
    openRef.current = name;
    setOpen(name);
  }, []);

  const openModal = useCallback(
    (name: UIModal) => {
      if (name === 'coupons' && openRef.current === 'cart') underRef.current = 'cart';
      else if (name !== 'coupons') underRef.current = null;
      set(name);
    },
    [set],
  );

  const closeModal = useCallback(() => {
    const next = openRef.current === 'coupons' && underRef.current === 'cart' ? 'cart' : null;
    underRef.current = null;
    set(next);
  }, [set]);

  const toggleModal = useCallback(
    (name: UIModal) => {
      if (openRef.current === name) closeModal();
      else openModal(name);
    },
    [closeModal, openModal],
  );

  const value = useMemo(() => ({ open, openModal, closeModal, toggleModal }), [open, openModal, closeModal, toggleModal]);
  return <UIContext.Provider value={value}>{children}</UIContext.Provider>;
}

export function useUI() {
  const ctx = useContext(UIContext);
  if (!ctx) throw new Error('useUI requires UIProvider');
  return ctx;
}
