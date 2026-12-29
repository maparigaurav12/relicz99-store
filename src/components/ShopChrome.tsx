'use client';

import { AttributionCapture } from '@/components/AttributionCapture';
import { CartDrawer } from '@/components/CartDrawer';
import { CouponModal } from '@/components/CouponModal';
import { GuestDetailsModal } from '@/components/GuestDetailsModal';
import { QuickOrderModal } from '@/components/QuickOrderModal';
import { Footer } from '@/components/Footer';
import { Header } from '@/components/Header';
import { MobileMenu } from '@/components/MobileMenu';
import { PageTransition } from '@/components/PageTransition';
import { PlayerVersionModal } from '@/components/PlayerVersionModal';
import { SearchModal } from '@/components/SearchModal';
import { SizeGuideModal } from '@/components/SizeGuideModal';
import { WishlistDrawer } from '@/components/WishlistDrawer';
import { Suspense, type ReactNode } from 'react';

export function ShopChrome({ children }: { children: ReactNode }) {
  return (
    <>
      <AttributionCapture />
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Header />
      {children}
      <Footer />
      <Suspense fallback={null}>
        <PageTransition />
      </Suspense>
      <MobileMenu />
      <SearchModal />
      <CartDrawer />
      <WishlistDrawer />
      <SizeGuideModal />
      <PlayerVersionModal />
      <CouponModal />
      <QuickOrderModal />
      <GuestDetailsModal />
    </>
  );
}