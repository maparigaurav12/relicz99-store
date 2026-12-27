import { JerseyListingClient } from '@/app/jerseys/JerseyListingClient';
import { JsonLd } from '@/components/JsonLd';
import { LIST_LIMIT, listingFacets, queryListing } from '@/lib/exeqra-public';
import { facetSets, parseListingSearchParams } from '@/lib/listing-params';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'All Jerseys: Football, Cricket and F1',
  description: 'Player Version football, cricket and Formula 1 jerseys. Filter by team, colour or price and order on WhatsApp.',
  alternates: { canonical: 'https://relicz99.com/jerseys/' },
};

export default async function JerseysPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { filters, q, sort, page } = parseListingSearchParams(sp);
  const [listing, facetsSource] = await Promise.all([
    queryListing({ filters, q, sort, page, limit: LIST_LIMIT }),
    listingFacets({}),
  ]);
  const facets = facetSets(facetsSource.products);
  const sportTabs = [
    { href: '/jerseys/', label: 'All', active: true },
    { href: '/football/', label: 'Football' },
    { href: '/cricket/', label: 'Cricket' },
    { href: '/formula-1/', label: 'Formula 1' },
  ];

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
      <JerseyListingClient
        products={listing.products}
        total={listing.total}
        page={listing.page}
        limit={listing.limit}
        title="All jerseys"
        intro="Player Version football, cricket and Formula 1 jerseys."
        facets={facets}
        sportTabs={sportTabs}
      />
    </>
  );
}