'use client';

import * as analytics from '@/lib/analytics';
import { useCart } from '@/components/providers/CartProvider';
import { money, priceOf } from '@/lib/format';
import { offerPrice } from '@/lib/matchday-display';
import type { CatalogProduct } from '@/lib/types/product';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

type Campaign = {
  campaign_id: string;
  slug: string;
  match_title: string;
  home_team: string;
  away_team: string;
  coupon_code?: string;
  discount_percentage?: number;
  home_product_ids?: string[];
  away_product_ids?: string[];
  product_ids?: string[];
};

export function ProductMatchdayOffer({ product, size, livePrice }: { product: CatalogProduct; size: string; livePrice: number }) {
  const search = useSearchParams();
  const cart = useCart();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [copied, setCopied] = useState('');
  const price = livePrice > 0 ? livePrice : priceOf(product, size);
  const productKey = (product.productId || 'R99-P' + String(product.id).padStart(3, '0')).toUpperCase();

  useEffect(() => {
    fetch('/api/matchday', { credentials: 'omit', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setCampaigns(data?.active || []))
      .catch(() => {});
  }, []);

  const campaign = useMemo(() => {
    const mine = (c: Campaign) =>
      [...(c.product_ids || []), ...(c.home_product_ids || []), ...(c.away_product_ids || [])]
        .map((x) => String(x).toUpperCase())
        .includes(productKey);
    const active = campaigns.filter(mine);
    if (!active.length) return null;
    const fromUrl = search.get('campaign');
    return (fromUrl && active.find((c) => c.slug === fromUrl)) || active[0];
  }, [campaigns, productKey, search]);

  const bagNote = useMemo(() => {
    if (!campaign?.coupon_code) return '';
    const code = search.get('code');
    if (code && code === campaign.coupon_code && cart.codes.includes(campaign.coupon_code)) {
      return campaign.coupon_code + ' is saved on your bag. Sign in to apply it at checkout.';
    }
    return '';
  }, [campaign, cart.codes, search]);

  if (!campaign || !(price > 0)) return null;

  const pct = campaign.discount_percentage || 15;
  const off = offerPrice(price, pct);
  const onHome = (campaign.home_product_ids || []).map((x) => String(x).toUpperCase()).includes(productKey);
  const onAway = (campaign.away_product_ids || []).map((x) => String(x).toUpperCase()).includes(productKey);
  const side = onHome ? campaign.home_team : onAway ? campaign.away_team : '';

  async function copyCode(code: string) {
    analytics.matchdayCouponCopy(code, { campaignId: campaign!.campaign_id, matchTitle: campaign!.match_title });
    try {
      await navigator.clipboard.writeText(code);
      setCopied('Copied');
    } catch {
      setCopied('Copy failed');
    }
    setTimeout(() => setCopied(''), 1800);
  }

  return (
    <aside className="md-pdp" data-md-pdp data-campaign={campaign.campaign_id} aria-label="Matchday offer">
      <p className="md-pdp-kicker">
        <span className="md-badge md-badge-active">Active</span> {pct}% Matchday Offer
      </p>
      <p className="md-pdp-match">
        {campaign.match_title}
        {side ? ' · ' + side : ''}
      </p>
      <p className="md-pdp-price">
        <strong>{money(off)}</strong> <s>{money(price)}</s> <span>with the matchday code</span>
      </p>
      {campaign.coupon_code ? (
        <p className="md-code">
          <span>Code</span> <strong>{campaign.coupon_code}</strong>{' '}
          <button type="button" className="md-copy" onClick={() => copyCode(campaign.coupon_code!)}>
            {copied || 'Copy'}
            <span className="sr"> code {campaign.coupon_code}</span>
          </button>
        </p>
      ) : null}
      <p className="md-pdp-note" data-md-pdp-note>
        {bagNote ||
          'Sign in to apply the code in your bag. The ' + pct + '% applies only to this match’s jerseys.'}
      </p>
      <Link className="md-pdp-back" href={'/matchday-specials/#' + campaign.slug}>
        Back to the match
      </Link>
    </aside>
  );
}