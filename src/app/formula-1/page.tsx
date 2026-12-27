import { JerseyListingClient } from '@/app/jerseys/JerseyListingClient';
import { LIST_LIMIT, listingFacets, queryListing } from '@/lib/exeqra-public';
import { facetSets, parseListingSearchParams } from '@/lib/listing-params';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';

const SPORT = 'Formula 1';

export const metadata: Metadata = {
  title: 'Formula 1 Jerseys',
  description: 'Mercedes AMG Petronas F1 team jerseys. Order on WhatsApp.',
  alternates: { canonical: 'https://relicz99.com/formula-1/' },
};

export default async function FormulaOnePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const { filters, q, sort, page } = parseListingSearchParams(sp, SPORT);
  const [listing, facetsSource] = await Promise.all([
    queryListing({ filters: { ...filters, sport: SPORT }, q, sort, page, limit: LIST_LIMIT }),
    listingFacets({ sport: SPORT }),
  ]);
  return (
    <JerseyListingClient
      products={listing.products}
      total={listing.total}
      page={listing.page}
      limit={listing.limit}
      title="Formula 1 jerseys"
      intro="Mercedes AMG Petronas team kits."
      sport={SPORT}
      facets={facetSets(facetsSource.products)}
      sportTabs={[
        { href: '/jerseys/', label: 'All' },
        { href: '/football/', label: 'Football' },
        { href: '/cricket/', label: 'Cricket' },
        { href: '/formula-1/', label: 'Formula 1', active: true },
      ]}
    />
  );
}