import { MatchdayClosedSection } from '@/components/MatchdayClosedMore';
import { MatchdayPageClient } from '@/components/MatchdayPageClient';
import { MatchdayVersusCard } from '@/components/MatchdayVersusCard';
import { JsonLd } from '@/components/JsonLd';
import type { MatchdayCampaignCard } from '@/lib/matchday-display';
import { loadCatalog } from '@/lib/exeqra-public';
import { matchdayResponse } from '@/lib/matchday';
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Matchday Specials: 15% Off Team Jerseys for Big Fixtures',
  description:
    'Choose your side. Wear your colours. Matchday Specials from Relicz99: 15% off selected team jerseys while each match campaign is live. Pick your team, choose your size and order on WhatsApp.',
  alternates: { canonical: 'https://relicz99.com/matchday-specials/' },
  openGraph: {
    title: 'Matchday Specials: 15% Off Team Jerseys for Big Fixtures | Relicz99',
    description:
      'Choose your side. Wear your colours. Matchday Specials from Relicz99: 15% off selected team jerseys while each match campaign is live.',
    url: 'https://relicz99.com/matchday-specials/',
  },
};

export default async function MatchdayPage() {
  const [res, catalog] = await Promise.all([
    matchdayResponse(new Request('https://relicz99.com/api/matchday')),
    loadCatalog().catch(() => null),
  ]);
  const data = (await res.json()) as {
    configured?: boolean;
    server_now?: string;
    active?: MatchdayCampaignCard[];
    upcoming?: MatchdayCampaignCard[];
    closed?: MatchdayCampaignCard[];
  };
  const products = catalog?.products ?? [];
  const serverNow = data.server_now ? Date.parse(data.server_now) : Date.now();

  const active = (data.active || []) as MatchdayCampaignCard[];
  const upcoming = (data.upcoming || []).slice(0, 5) as MatchdayCampaignCard[];
  const closed = (data.closed || []) as MatchdayCampaignCard[];
  const none = !active.length && !upcoming.length && !closed.length;

  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://relicz99.com/' },
      { '@type': 'ListItem', position: 2, name: 'Matchday Specials', item: 'https://relicz99.com/matchday-specials/' },
    ],
  };

  const collection = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Matchday Specials',
    url: 'https://relicz99.com/matchday-specials/',
    description: 'Matchday offers on selected team jerseys from Relicz99.',
  };

  return (
    <>
      <JsonLd data={[breadcrumb, collection]} />
      <div className="matchday" data-matchday>
        <section className="md-hero" aria-labelledby="md-title">
          <div className="md-hero-copy">
            <p className="md-kicker">Relicz99 · Choose your side. Wear your colours.</p>
            <h1 className="md-title" id="md-title">
              <span>Matchday</span> <span>Specials</span>
            </h1>
            <p className="md-sub">Your team. Your colours. Your matchday.</p>
            <p className="md-support">Get match-ready with exclusive offers on selected team jerseys.</p>
            <div className="ctas">
              <a className="btn btn-gold" href="#active-matches" data-md-cta>
                Explore active matches
                <svg className="arrow" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 12h15M13 6l6 6-6 6" />
                </svg>
              </a>
            </div>
          </div>
          <div className="md-hero-art" aria-hidden="true">
            <span className="md-hero-vs">VS</span>
            <span className="md-hero-ring" />
            <span className="md-hero-line" />
          </div>
        </section>

        {active.length ? (
          <section className="md-section md-active" id="active-matches" tabIndex={-1} aria-labelledby="md-active-title">
            <div className="md-head">
              <p className="md-kicker">Live now</p>
              <h2 className="big" id="md-active-title">
                Active matches
              </h2>
              <p className="md-note">Pick your side. Each active match has its own 15% coupon for its jerseys.</p>
            </div>
            <div className="md-list" data-md-active>
              {active.map((c) => (
                <MatchdayVersusCard key={c.slug} campaign={c} products={products} serverNow={serverNow} />
              ))}
            </div>
          </section>
        ) : null}

        {upcoming.length ? (
          <section className="md-section md-upcoming" id="upcoming-matches" tabIndex={-1} aria-labelledby="md-upcoming-title">
            <div className="md-head">
              <p className="md-kicker">On the fixture list</p>
              <h2 className="big" id="md-upcoming-title">
                Next 5 upcoming matches
              </h2>
              <p className="md-note">Each matchday offer opens 5 days before kickoff.</p>
            </div>
            <div className="md-list" data-md-upcoming>
              {upcoming.map((c) => (
                <MatchdayVersusCard key={c.slug} campaign={c} products={products} serverNow={serverNow} />
              ))}
            </div>
          </section>
        ) : null}

        {closed.length ? (
          <section className="md-section md-closed" id="closed-matches" tabIndex={-1} aria-labelledby="md-closed-title">
            <div className="md-head">
              <p className="md-kicker">Full time</p>
              <h2 className="big" id="md-closed-title">
                Closed matches
              </h2>
              <p className="md-note">These matchday offers have ended. Jerseys still in stock are listed at their normal price.</p>
            </div>
            <MatchdayClosedSection closed={closed} products={products} serverNow={serverNow} />
          </section>
        ) : null}

        {none ? (
          <div className="empty md-empty" data-md-empty>
            <h2>No matchday campaigns right now</h2>
            <p>
              {data.configured === false
                ? 'Matchday campaigns aren’t published yet. Every jersey we list is in the shop.'
                : 'New matchday offers appear here before big fixtures. Every jersey we list is in the shop.'}
            </p>
            <div className="ctas">
              <Link className="btn" href="/jerseys/">
                Shop all jerseys
              </Link>
            </div>
          </div>
        ) : null}

        <p className="md-foot-note">
          Matchday offers open 5 days before kickoff and close at the end of the day after the match. Kickoff times are
          shown in your local time. Sign in to apply a matchday coupon in your bag. Opening WhatsApp sends an enquiry;
          your order is confirmed only after you send the message and we reply.
        </p>
        <MatchdayPageClient hasActive={active.length > 0} hasUpcoming={upcoming.length > 0} />
      </div>
    </>
  );
}