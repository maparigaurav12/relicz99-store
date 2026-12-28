import { AdminCouponsPanel } from '@/components/admin/AdminCouponsPanel';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Admin: Coupons',
  robots: { index: false, follow: false },
};

export default function AdminCouponsPage() {
  return <AdminCouponsPanel />;
}