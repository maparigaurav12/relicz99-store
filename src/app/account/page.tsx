import { AccountDashboard } from '@/components/AccountDashboard';
import { AuthGate } from '@/components/AuthGate';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Account',
  robots: { index: false },
};

export default function AccountPage() {
  return (
    <div className="member-page">
      <AuthGate>
        <AccountDashboard />
      </AuthGate>
    </div>
  );
}