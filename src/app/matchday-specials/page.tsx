import { MatchdayVersusCard } from '@/components/MatchdayVersusCard';
import { JsonLd } from '@/components/JsonLd';
import { matchdayResponse } from '@/lib/matchday';
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Matchday Specials: 15% Off Team Jerseys for Big Fixtures',
  description:
    'Choose your side. Wear your colours. Matchday Specials from Relicz99: 15% off selected team jerseys while each match campaign is live.',
  alternates: { canonical: 'https://relicz99.com/matchday-specials/' },
};

export default async function MatchdayPage() {
  const res = await matchdayResponse(new Request('https://relicz99.com/api/matchday'));
  const data = (await res.json()) as {
    active?: Record<string, unknown>[];
    upcoming?: Record<string, unknown>[];
    closed?: Record<string, unknown>[];
  };

  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://relicz99.com/' },
      { '@type': 'ListItem', position: 2, name: 'Matchday Specials', item: 'https://relicz99.com/matchday-specials/' },
    ],
  };

  const active = data.active || [];
  const upcoming = data.upcoming || [];
  const closed = (data.closed || []).slice(0, 5);

  return (
    <>
      <JsonLd data={breadcrumb} />
      <div className="matchday" data-matchday>
        <section className="md-hero" aria-labelledby="md-title">
          <div className="md-hero-copy">
            <p className="md-kicker">Relicz99 · Choose your side. Wear your colours.</p>
            <h1 className="md-title" id="md-title">
              <span>Matchday</span> <span>Specials</span>
            </h1>
            <p className="md-sub">Your team. Your colours. Your matchday.</p>
            <p className="md-support">Get match-ready with exclusive offers on selected team jerseys.</p>
            <HeroCta />
          </div>
        </section>
        {active.length ? (
          <section className="md-section md-active" id="active-matches">
            <div className="md-head">
              <p className="md-kicker">Live now</p>
              <h2 className="big">Active matches</h2>
            </div>
            <div className="md-list">
              {active.map((c, i) => (
                <MatchdayVersusCard key={String(c.slug || i)} campaign={c as Parameters<typeof MatchdayVersusCard>[0]['campaign']} />
              ))}
            </div>
          </section>
        ) : null}
        {upcoming.length ? (
          <section className="md-section md-upcoming" id="upcoming-matches">
            <div className="md-head">
              <h2 className="big">Upcoming matches</h2>
            </div>
            <div className="md-list">
              {upcoming.slice(0, 5).map((c, i) => (
                <MatchdayVersusCard key={String(c.slug || i)} campaign={c as Parameters<typeof MatchdayVersusCard>[0]['campaign']} />
              ))}
            </div>
          </section>
        ) : null}
        {closed.length ? (
          <section className="md-section md-closed" id="closed-matches">
            <div className="md-head">
              <h2 className="big">Closed matches</h2>
            </div>
            <div className="md-list">
              {closed.map((c, i) => (
                <MatchdayVersusCard key={String(c.slug || i)} campaign={c as Parameters<typeof MatchdayVersusCard>[0]['campaign']} />
              ))}
            </div>
          </section>
        ) : null}
        {!active.length && !upcoming.length && !closed.length ? (
          <div className="empty md-empty">
            <h2>No matchday campaigns right now</h2>
            <p>New matchday offers appear here before big fixtures.</p>
            <Link className="btn" href="/jerseys/">
              Shop all jerseys
            </Link>
          </div>
        ) : null}
        <p className="md-foot-note">
          Matchday offers open before kickoff and close after the match. Sign in to apply a matchday coupon in your bag.
        </p>
      </div>
    </>
  );
}

function HeroCta() {
  return (
    <div className="ctas">
      <a className="btn btn-gold" href="#active-matches">
        Explore active matches
      </a>
    </div>
  );
}