'use client';

import { ShopChrome } from '@/components/ShopChrome';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

export function AppChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '';
  if (pathname.startsWith('/admin')) {
    return <>{children}</>;
  }
  return (
    <ShopChrome>
      <main id="main">{children}</main>
    </ShopChrome>
  );
}