import { AdminBody } from '@/components/AdminBody';
import { AdminShell } from '@/components/admin/AdminShell';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Admin: Dashboard',
  description: 'Relicz99 admin.',
  robots: { index: false, follow: false },
  openGraph: {
    title: 'Admin: Dashboard | Relicz99',
    description: 'Relicz99 admin.',
    url: 'https://relicz99.com/admin/',
  },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <AdminBody>
      <AdminShell>{children}</AdminShell>
    </AdminBody>
  );
}
