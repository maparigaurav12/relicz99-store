import { AdminUsersPanel } from '@/components/admin/AdminUsersPanel';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Admin: Users & Creators',
  robots: { index: false, follow: false },
};

export default function AdminUsersPage() {
  return <AdminUsersPanel />;
}