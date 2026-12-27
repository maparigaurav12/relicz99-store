import { JerseyListingClient } from '@/app/jerseys/JerseyListingClient';
import { JsonLd } from '@/components/JsonLd';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Formula 1 Jerseys',
  description: 'Player Version Formula 1 team jerseys. Order on WhatsApp.',
  alternates: { canonical: 'https://relicz99.com/formula-1/' },
};

export default function FormulaOnePage() {
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://relicz99.com/' },
      { '@type': 'ListItem', position: 2, name: 'Formula 1 jerseys', item: 'https://relicz99.com/formula-1/' },
    ],
  };

  return (
    <>
      <JsonLd data={breadcrumb} />
      <JerseyListingClient
        initialTitle="Formula 1 jerseys"
        breadcrumbLabel="Formula 1 jerseys"
        pageSport="formula-1"
      />
    </>
  );
}