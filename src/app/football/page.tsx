import { JerseyListingClient } from '@/app/jerseys/JerseyListingClient';
import { LIST_LIMIT, listingFacets, queryListing } from '@/lib/exeqra-public';
import { facetSets, parseListingSearchParams } from '@/lib/listing-params';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';

const SPORT = 'Football';

export const metadata: Metadata = {
  title: 'Football Jerseys',
  description: 'Player Version football club jerseys. Order on WhatsApp.',
  alternates: { canonical: 'https://relicz99.com/football/' },
};

export default async function FootballPage({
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
      title="Football jerseys"
      intro="Club home, away and special kits."
      sport={SPORT}
      facets={facetSets(facetsSource.products)}
      sportTabs={[
        { href: '/jerseys/', label: 'All' },
        { href: '/football/', label: 'Football', active: true },
        { href: '/cricket/', label: 'Cricket' },
        { href: '/formula-1/', label: 'Formula 1' },
      ]}
    />
  );
}