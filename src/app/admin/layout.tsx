import { AdminBody } from '@/components/AdminBody';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Admin: Matchday Campaigns',
  description: 'Relicz99 admin.',
  robots: { index: false, follow: false },
  openGraph: {
    title: 'Admin: Matchday Campaigns | Relicz99',
    description: 'Relicz99 admin.',
    url: 'https://relicz99.com/admin/',
  },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminBody>{children}</AdminBody>;
}