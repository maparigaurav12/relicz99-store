import { JerseyListingClient } from '@/app/jerseys/JerseyListingClient';
import { JsonLd } from '@/components/JsonLd';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Football Jerseys',
  description: 'Player Version football club jerseys. Filter by team, kit or season and order on WhatsApp.',
  alternates: { canonical: 'https://relicz99.com/football/' },
};

export default function FootballPage() {
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://relicz99.com/' },
      { '@type': 'ListItem', position: 2, name: 'Football jerseys', item: 'https://relicz99.com/football/' },
    ],
  };

  return (
    <>
      <JsonLd data={breadcrumb} />
      <JerseyListingClient initialTitle="Football jerseys" breadcrumbLabel="Football jerseys" pageSport="football" />
    </>
  );
}