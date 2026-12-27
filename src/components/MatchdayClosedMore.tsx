'use client';

import { MatchdayVersusCard } from '@/components/MatchdayVersusCard';
import type { MatchdayCampaignCard } from '@/lib/matchday-display';
import type { CatalogProduct } from '@/lib/types/product';
import { useState } from 'react';

export function MatchdayClosedSection({
  closed,
  products,
  serverNow,
}: {
  closed: MatchdayCampaignCard[];
  products: CatalogProduct[];
  serverNow: number;
}) {
  const [shown, setShown] = useState(4);
  const slice = closed.slice(0, shown);
  if (!closed.length) return null;
  return (
    <>
      <div className="md-list" data-md-closed>
        {slice.map((c) => (
          <MatchdayVersusCard key={c.slug} campaign={c} products={products} serverNow={serverNow} />
        ))}
      </div>
      {shown < closed.length ? (
        <button type="button" className="btn btn-line md-more" data-md-more onClick={() => setShown((n) => n + 4)}>
          Show more
        </button>
      ) : null}
    </>
  );
}