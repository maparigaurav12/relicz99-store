'use client';

import { AuthProvider } from '@/components/providers/AuthProvider';
import { CartProvider } from '@/components/providers/CartProvider';
import { CatalogProvider } from '@/components/providers/CatalogProvider';
import { GuestCheckoutProvider } from '@/components/providers/GuestCheckoutProvider';
import { QuickOrderProvider } from '@/components/providers/QuickOrderProvider';
import { UIProvider } from '@/components/providers/UIProvider';
import { WishlistProvider } from '@/components/providers/WishlistProvider';
import type { LoadedCatalog } from '@/lib/exeqra-public';
import type { ReactNode } from 'react';

export function Providers({ children, catalog }: { children: ReactNode; catalog?: LoadedCatalog | null }) {
  return (
    <CatalogProvider initial={catalog ?? null}>
      <AuthProvider>
        <WishlistProvider>
          <CartProvider>
            <QuickOrderProvider>
              <GuestCheckoutProvider>
                <UIProvider>{children}</UIProvider>
              </GuestCheckoutProvider>
            </QuickOrderProvider>
          </CartProvider>
        </WishlistProvider>
      </AuthProvider>
    </CatalogProvider>
  );
}