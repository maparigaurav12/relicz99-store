import { JerseyListingClient } from '@/app/jerseys/JerseyListingClient';
import { JsonLd } from '@/components/JsonLd';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Cricket Jerseys',
  description: 'Player Version India cricket jerseys. Order on WhatsApp.',
  alternates: { canonical: 'https://relicz99.com/cricket/' },
};

export default function CricketPage() {
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://relicz99.com/' },
      { '@type': 'ListItem', position: 2, name: 'Cricket jerseys', item: 'https://relicz99.com/cricket/' },
    ],
  };

  return (
    <>
      <JsonLd data={breadcrumb} />
      <JerseyListingClient initialTitle="Cricket jerseys" breadcrumbLabel="Cricket jerseys" pageSport="cricket" />
    </>
  );
}