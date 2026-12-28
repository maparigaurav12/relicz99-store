import { AdminOrdersPanel } from '@/components/admin/AdminOrdersPanel';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Admin: Orders',
  robots: { index: false, follow: false },
};

export default function AdminOrdersPage() {
  return <AdminOrdersPanel />;
}