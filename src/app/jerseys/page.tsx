import { JerseyListingClient } from '@/app/jerseys/JerseyListingClient';
import { JsonLd } from '@/components/JsonLd';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'All Jerseys: Football, Cricket and F1',
  description: 'Player Version football, cricket and Formula 1 jerseys. Filter by team, colour or price and order on WhatsApp.',
  alternates: { canonical: 'https://relicz99.com/jerseys/' },
};

export default function JerseysPage() {
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://relicz99.com/' },
      { '@type': 'ListItem', position: 2, name: 'All jerseys', item: 'https://relicz99.com/jerseys/' },
    ],
  };

  return (
    <>
      <JsonLd data={breadcrumb} />
      <JerseyListingClient initialTitle="All jerseys" breadcrumbLabel="All jerseys" />
    </>
  );
}