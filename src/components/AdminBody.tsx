'use client';

import { useEffect, type ReactNode } from 'react';

export function AdminBody({ children }: { children: ReactNode }) {
  useEffect(() => {
    document.body.classList.add('admin');
    return () => document.body.classList.remove('admin');
  }, []);

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      {children}
    </>
  );
}