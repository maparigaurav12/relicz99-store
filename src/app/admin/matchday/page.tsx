import { AdminConsole } from '@/components/AdminConsole';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Admin: Matchday Campaigns',
  robots: { index: false, follow: false },
};

export default function AdminMatchdayPage() {
  return <AdminConsole />;
}
