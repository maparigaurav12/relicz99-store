import { AccountDashboard } from '@/components/AccountDashboard';
import { JsonLd } from '@/components/JsonLd';
import type { Metadata } from 'next';
import Link from 'next/link';

const crumbsLd = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://relicz99.com/' },
    { '@type': 'ListItem', position: 2, name: 'Account and rewards', item: 'https://relicz99.com/account/' },
  ],
};

export const metadata: Metadata = {
  title: 'Account and Rewards',
  description:
    'How Relicz99 store credit and referrals will work, plus your bag, saved jerseys and orders opened in WhatsApp on this device.',
  alternates: { canonical: 'https://relicz99.com/account/' },
  openGraph: {
    title: 'Account and Rewards | Relicz99',
    description:
      'How Relicz99 store credit and referrals will work, plus your bag, saved jerseys and orders opened in WhatsApp on this device.',
    url: 'https://relicz99.com/account/',
  },
};

export default function AccountPage() {
  return (
    <>
      <JsonLd data={crumbsLd} />
      <div className="list-top">
        <div className="list-title">
          <nav className="crumbs" aria-label="Breadcrumb">
            <ol>
              <li>
                <Link href="/">Home</Link>
              </li>
              <li>
                <span aria-current="page">Account and rewards</span>
              </li>
            </ol>
          </nav>
          <h1 className="big">Account and rewards</h1>
          <p data-auth-intro="on" hidden>
            Your details and orders, and how rewards will work once they open.
          </p>
          <p data-auth-intro="off" hidden>
            Accounts and rewards aren’t open yet. Here’s how they’ll work, and what this browser has saved for you.
          </p>
        </div>
      </div>
      <AccountDashboard />
    </>
  );
}