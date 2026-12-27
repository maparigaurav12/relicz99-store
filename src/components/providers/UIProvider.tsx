'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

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
  const openModal = useCallback((name: UIModal) => setOpen(name), []);
  const closeModal = useCallback(() => setOpen(null), []);
  const toggleModal = useCallback((name: UIModal) => setOpen((cur) => (cur === name ? null : name)), []);
  const value = useMemo(() => ({ open, openModal, closeModal, toggleModal }), [open, openModal, closeModal, toggleModal]);
  return <UIContext.Provider value={value}>{children}</UIContext.Provider>;
}

export function useUI() {
  const ctx = useContext(UIContext);
  if (!ctx) throw new Error('useUI requires UIProvider');
  return ctx;
}