'use client';

import * as analytics from '@/lib/analytics';
import {
  crestInitials,
  countdown,
  dateLabel,
  defaultJerseyPrice,
  jerseyHref,
  kickoffLabel,
  money,
  offerPrice,
  sideProducts,
  zoneLabel,
  type MatchdayCampaignCard,
} from '@/lib/matchday-display';
import type { CatalogProduct } from '@/lib/types/product';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

const PLACEHOLDER_JERSEY = (
  <svg className="md-jersey-placeholder" viewBox="0 0 500 560" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="md-ph-body" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#c9c4b8" stopOpacity=".58" />
        <stop offset=".6" stopColor="#9a948a" stopOpacity=".46" />
        <stop offset="1" stopColor="#6b665c" stopOpacity=".5" />
      </linearGradient>
      <linearGradient id="md-ph-sleeve" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#b9b4a8" stopOpacity=".5" />
        <stop offset="1" stopColor="#6b665c" stopOpacity=".46" />
      </linearGradient>
    </defs>
    <path
      d="M186 34 96 62 18 150l62 62 34-30-4 330c90 16 190 16 280 0l-4-330 34 30 62-62-78-88-90-28c-10 34-118 34-128 0Z"
      fill="url(#md-ph-body)"
      stroke="#dad6cd"
      strokeOpacity=".26"
      strokeWidth="3"
      strokeLinejoin="round"
    />
    <path d="M96 62 18 150l62 62 34-30 14-104Z" fill="url(#md-ph-sleeve)" opacity=".55" />
    <path d="M404 62l78 88-62 62-34-30-14-104Z" fill="url(#md-ph-sleeve)" opacity=".55" />
  </svg>
);

function Crest({ team, slug, size = '' }: { team: string; slug?: string; size?: string }) {
  const { key, a, b, initials } = crestInitials(team, slug, size);
  return (
    <span className={'md-crest' + (size ? ' ' + size : '')} data-team={team}>
      {key ? (
        <img
          src={'/assets/crests/' + key + '.svg'}
          alt={team + ' crest'}
          loading="lazy"
          decoding="async"
          data-crest
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
      ) : null}
      <span className="md-mono" style={{ ['--mono-a' as string]: a, ['--mono-b' as string]: b }} aria-hidden="true">
        <span>{initials}</span>
      </span>
    </span>
  );
}

function MatchdayJersey({
  p,
  campaign,
  side,
  state,
}: {
  p: CatalogProduct;
  campaign: MatchdayCampaignCard;
  side: 'home' | 'away';
  state: string;
}) {
  const active = state === 'ACTIVE';
  const pct = campaign.discount_percentage || 15;
  const now = defaultJerseyPrice(p);
  const off = offerPrice(now, pct);
  const sizes = (p.sizes || ['S', 'M', 'L', 'XL', 'XXL']).filter((s) => !(p.soldOutSizes || []).includes(s));
  const href = jerseyHref(p, campaign, side, active);

  return (
    <Link
      className="md-jersey"
      href={href}
      data-md-jersey={p.productId || 'R99-P' + String(p.id).padStart(3, '0')}
      onClick={() =>
        analytics.selectPromotion({
          campaignId: campaign.campaign_id,
          matchTitle: campaign.match_title,
          team: side === 'home' ? campaign.home_team : campaign.away_team,
          product: { ...p, price: now },
        })
      }
    >
      <span className="md-jersey-photo">
        {p.image ? (
          <img src={p.image} alt={p.name + ' jersey'} loading="lazy" decoding="async" data-md-photo />
        ) : (
          <span className="md-jersey-nophoto">{p.name}</span>
        )}
      </span>
      <span className="md-jersey-text">
        <span className="md-jersey-name">{p.name}</span>
        <span className="md-jersey-price">
          {active ? (
            <>
              <s>{money(now)}</s> <strong>{money(off)}</strong>{' '}
              <span className="md-jersey-off">with {campaign.coupon_code}</span>
            </>
          ) : (
            <strong>{money(now)}</strong>
          )}
        </span>
        {sizes.length ? <span className="md-jersey-sizes">Sizes {sizes.join(' · ')}</span> : null}
        <span className="md-jersey-cta">
          {active ? 'Choose this jersey' : 'View jersey'} <span aria-hidden="true">→</span>
        </span>
      </span>
    </Link>
  );
}

function MatchdaySide({
  campaign,
  side,
  products,
  state,
  otherCount,
}: {
  campaign: MatchdayCampaignCard;
  side: 'home' | 'away';
  products: CatalogProduct[];
  state: string;
  otherCount: number;
}) {
  const team = side === 'home' ? campaign.home_team : campaign.away_team;
  const slug = side === 'home' ? campaign.home_team_slug : campaign.away_team_slug;
  const { a, b } = crestInitials(team, slug);
  const list = sideProducts(campaign, side, products);

  return (
    <div
      className={'md-side md-' + side + (list.length ? '' : ' is-unavailable')}
      data-md-side={side}
      style={{ ['--team' as string]: a, ['--team-2' as string]: b }}
    >
      <div className="md-side-team">
        <Crest team={team} slug={slug} />
        <h3>{team}</h3>
        <span className="md-ha">{side === 'home' ? 'Home' : 'Away'}</span>
      </div>
      {list.length ? (
        <>
          {list.length > 1 ? <p className="md-pick">Pick a kit</p> : null}
          <div className={'md-jerseys' + (list.length > 1 ? ' many' : '')}>
            {list.map((p) => (
              <MatchdayJersey key={p.id} p={p} campaign={campaign} side={side} state={state} />
            ))}
          </div>
        </>
      ) : (
        <>
          {otherCount > 1 ? (
            <p className="md-pick md-ghost" aria-hidden="true">
              Pick a kit
            </p>
          ) : null}
          <div className={'md-jerseys' + (otherCount > 1 ? ' many' : '')}>
            <div className="md-jersey md-jersey--unavailable" role="img" aria-label={team + ' jersey currently unavailable'}>
              <span className="md-jersey-photo">{PLACEHOLDER_JERSEY}</span>
              <span className="md-jersey-text">
                <span className="md-jersey-name">Jersey currently unavailable</span>
                <span className="md-jersey-sizes">Not currently in stock</span>
                <span className="md-jersey-price md-ghost" aria-hidden="true">
                  <strong>&nbsp;</strong>
                  {state === 'ACTIVE' ? <span className="md-jersey-off">&nbsp;</span> : null}
                </span>
                <span className="md-jersey-cta md-ghost" aria-hidden="true">
                  &nbsp;
                </span>
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function MatchdayOfferBlock({ campaign, state }: { campaign: MatchdayCampaignCard; state: string }) {
  const [copyLabel, setCopyLabel] = useState('Copy');
  const pct = campaign.discount_percentage || 15;

  async function copy() {
    if (!campaign.coupon_code) return;
    analytics.matchdayCouponCopy(campaign.coupon_code, {
      campaignId: campaign.campaign_id,
      matchTitle: campaign.match_title,
    });
    try {
      await navigator.clipboard.writeText(campaign.coupon_code);
      setCopyLabel('Copied');
    } catch {
      setCopyLabel('Copy failed');
    }
    setTimeout(() => setCopyLabel('Copy'), 1800);
  }

  if (state === 'ACTIVE') {
    return (
      <div className="md-offer">
        <p className="md-offer-badge">
          <strong>{pct}% off</strong> Matchday offer
        </p>
        {campaign.coupon_code ? (
          <p className="md-code">
            <span>Use code</span> <strong data-md-code>{campaign.coupon_code}</strong>{' '}
            <button type="button" className="md-copy" data-md-copy={campaign.coupon_code} onClick={copy}>
              {copyLabel}
              <span className="sr"> code {campaign.coupon_code}</span>
            </button>
          </p>
        ) : null}
        <p className="md-offer-note">
          Sign in and apply the code in your bag. It takes {pct}% off this match’s jerseys only.
        </p>
      </div>
    );
  }
  if (state === 'UPCOMING') {
    return (
      <div className="md-offer is-locked">
        <p className="md-offer-badge">{pct}% Matchday offer</p>
        <p className="md-offer-note">
          Offer unlocks{' '}
          <time dateTime={campaign.opens_at}>{kickoffLabel(campaign.opens_at)}</time>
        </p>
      </div>
    );
  }
  return (
    <div className="md-offer is-closed">
      <p className="md-offer-note">Matchday offer ended</p>
    </div>
  );
}

function CountdownLine({
  label,
  to,
  serverNow,
}: {
  label: string;
  to: string;
  serverNow: number;
}) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  const left = countdown(to, now);
  if (!left) return null;
  return (
    <p className="md-count" data-md-countdown={to}>
      <span>{label}</span> <strong>{left}</strong>
    </p>
  );
}

export function MatchdayVersusCard({
  campaign,
  products,
  serverNow,
}: {
  campaign: MatchdayCampaignCard;
  products: CatalogProduct[];
  serverNow: number;
}) {
  const state = campaign.status;
  const beforeKickoff = Date.parse(campaign.kickoff_at) > serverNow;
  const cdTo = state === 'UPCOMING' ? campaign.opens_at : campaign.kickoff_at;
  const cdLabel = state === 'UPCOMING' ? 'Offer opens in' : 'Kickoff in';
  const homeCount = sideProducts(campaign, 'home', products).length;
  const awayCount = sideProducts(campaign, 'away', products).length;
  const tz = useMemo(() => zoneLabel(), []);

  return (
    <article
      className={'md-card is-' + state.toLowerCase()}
      id={campaign.slug}
      data-campaign={campaign.campaign_id}
      aria-labelledby={campaign.slug + '-title'}
    >
      <header className="md-card-head">
        <div className="md-meta">
          <span className={'md-badge md-badge-' + state.toLowerCase()}>{state}</span>
          {campaign.competition ? <span className="md-comp">{campaign.competition}</span> : null}
        </div>
        <h3 className="sr" id={campaign.slug + '-title'}>
          {campaign.match_title}
        </h3>
        <p className="md-when">
          {state === 'CLOSED' ? 'Played ' : 'Kickoff '}
          <time dateTime={campaign.kickoff_at}>
            {state === 'CLOSED' ? dateLabel(campaign.kickoff_at) : kickoffLabel(campaign.kickoff_at)}
          </time>
          {tz && state !== 'CLOSED' ? <span className="md-tz"> {tz}</span> : null}
        </p>
        {state === 'ACTIVE' && beforeKickoff ? (
          <CountdownLine label={cdLabel} to={cdTo} serverNow={serverNow} />
        ) : null}
        {state === 'UPCOMING' ? <CountdownLine label={cdLabel} to={cdTo} serverNow={serverNow} /> : null}
        {state === 'ACTIVE' && !beforeKickoff ? (
          <p className="md-count">
            <span>Offer ends</span> <strong>{kickoffLabel(campaign.closes_at)}</strong>
          </p>
        ) : null}
      </header>
      <div className="md-versus">
        <MatchdaySide campaign={campaign} side="home" products={products} state={state} otherCount={awayCount} />
        <div className="md-vs" aria-hidden="true">
          <span>VS</span>
        </div>
        <MatchdaySide campaign={campaign} side="away" products={products} state={state} otherCount={homeCount} />
      </div>
      {state !== 'CLOSED' ? (
        <p className="md-choose">{state === 'ACTIVE' ? 'Choose your side' : 'Preview the jerseys'}</p>
      ) : null}
      {state !== 'CLOSED' ? <MatchdayOfferBlock campaign={campaign} state={state} /> : null}
    </article>
  );
}