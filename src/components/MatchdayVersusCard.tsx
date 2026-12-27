import Link from 'next/link';

export type MatchdayCampaign = {
  slug: string;
  match_title: string;
  home_team: string;
  away_team: string;
  coupon_code?: string;
  discount_percentage?: number;
  status: string;
};

export function MatchdayVersusCard({ campaign }: { campaign: MatchdayCampaign }) {
  return (
    <article className="md-card">
      <div className="md-teams">
        <span className="md-team">{campaign.home_team}</span>
        <span className="md-vs">VS</span>
        <span className="md-team">{campaign.away_team}</span>
      </div>
      <h3 className="md-match">{campaign.match_title}</h3>
      {campaign.coupon_code ? (
        <p className="md-offer">
          {campaign.discount_percentage || 15}% off with code <strong>{campaign.coupon_code}</strong>
        </p>
      ) : null}
      <div className="ctas">
        <Link className="btn btn-gold" href={'/matchday-specials/#' + campaign.slug}>
          View match
        </Link>
      </div>
    </article>
  );
}