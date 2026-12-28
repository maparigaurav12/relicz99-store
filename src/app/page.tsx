import { HomePicks, HomePrices } from '@/components/HomePicks';
import { HomeCollectionRail } from '@/components/HomeCollectionRail';
import { OpenSizeGuideButton } from '@/components/OpenSizeGuideButton';
import { ProductCard } from '@/components/ProductCard';
import { IconArrow } from '@/components/icons';
import {
  heroLineup,
  inCategory,
  inCollection,
  indiaBackIndex,
  indiaSectionTitle,
  pluralJerseys,
  priceFrom,
  sportHref,
  topCategories,
} from '@/lib/catalog-live';
import { loadCatalog, queryCollectionPage } from '@/lib/exeqra-public';
import { storeConfig } from '@/lib/store-config';
import { initials, money } from '@/lib/format';
import type { CatalogProduct } from '@/lib/types/product';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

const LEAD_SIZES = ['(min-width:900px) 46vw, 100vw', '(min-width:900px) 24vw, 50vw'] as const;

export default async function HomePage() {
  let catalog;
  let club;
  let away;
  try {
    [catalog, club, away] = await Promise.all([
      loadCatalog(),
      queryCollectionPage('26-27-club-jerseys', { limit: 1 }),
      queryCollectionPage('away-days', { limit: 1 }),
    ]);
  } catch {
    return (
      <section className="hero">
        <h1>Wear your game</h1>
        <p>Our catalogue is loading from EXEQRA. Refresh in a moment.</p>
      </section>
    );
  }

  const minPrice = Math.min(...catalog.products.map((p) => p.price || 0).filter(Boolean));
  const sports = topCategories(catalog.categories);
  const cricket = catalog.categories.find((c) => c.slug === 'cricket' || /^cricket$/i.test(c.name));
  const indiaItems = cricket ? inCategory(catalog.products, cricket) : [];
  const teams = [...new Set(catalog.products.filter((p) => p.sport === 'Football').map((p) => p.team))].sort().slice(0, 12);
  const clubItems = club.notFound ? [] : inCollection(catalog.products, '26-27-club-jerseys');
  const awayItems = away.notFound ? [] : inCollection(catalog.products, 'away-days');
  const heroItems = heroLineup(catalog.products);
  const indiaBack = indiaBackIndex(indiaItems);

  return (
    <>
      <section className="hero" id="home">
        <h1>
          Wear <br />
          your game
        </h1>
        <div className="lineup" data-hero aria-label="Featured jerseys">
          {heroItems.map((p, i) => (
            <Link key={p.id} href={'/' + p.path} className={'n' + i}>
              {p.image ? (
                <img
                  src={p.image}
                  sizes={
                    i === 2
                      ? '(min-width:900px) 27vw, (min-width:700px) 42vw, 77vw'
                      : '(min-width:900px) 24vw, (min-width:700px) 37vw, 62vw'
                  }
                  alt={p.name + ' jersey'}
                  {...(i === 2 ? { fetchPriority: 'high' as const } : { decoding: 'async' as const })}
                  data-initials={initials(p.name)}
                />
              ) : (
                <div className="no-photo">
                  <span>{initials(p.name)}</span>
                </div>
              )}
              <span>{p.name}</span>
            </Link>
          ))}
        </div>
        <div className="hero-row">
          <p>
            Player Version jerseys for football, cricket and Formula 1, <span data-prices="">from {money(minPrice)}</span>. Pick your size and order on WhatsApp.
          </p>
          <div className="ctas">
            <Link className="btn btn-gold" href="/jerseys/">
              Shop jerseys
              <IconArrow />
            </Link>
            <Link className="btn btn-ghost" href="/collections/">
              Explore collections
            </Link>
          </div>
        </div>
      </section>

      <section className="block" id="collections">
        <h2 className="big">Shop by sport</h2>
        <div className="sports" data-sports>
          {sports.map((c) => {
            const items = inCategory(catalog.products, c);
            const img = c.image || items[0]?.image || '';
            return (
              <Link key={c.id} className={'sport ' + c.slug} id={c.slug} href={sportHref(c.slug)}>
                <div className="sport-text">
                  <h3>{c.label || c.name}</h3>
                  <p>{items.length ? pluralJerseys(items.length) + ', ' + priceFrom(items) : 'Coming soon'}</p>
                </div>
                <div className="sport-photo">
                  {img ? (
                    <img
                      src={img}
                      sizes="(min-width:700px) 45vw, 100vw"
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                  ) : null}
                </div>
                <IconArrow />
              </Link>
            );
          })}
        </div>
      </section>

      {clubItems.length ? (
        <section className="block season" id="collection" data-home-collection="26-27-club-jerseys">
          <div className="head">
            <h2 className="big" data-collection-heading>
              {String(club.collection?.collection_name || 'Collection')}
            </h2>
            <Link
              className="more"
              data-collection-more
              href={'/collections/?slug=' + encodeURIComponent('26-27-club-jerseys')}
            >
              See all {clubItems.length}
              <IconArrow />
            </Link>
          </div>
          <div className="grid lead" data-collection-grid>
            {clubItems.map((p, i) => (
              <ProductCard key={p.id} product={p} photoSizes={LEAD_SIZES[i ? 1 : 0]} />
            ))}
          </div>
        </section>
      ) : null}

      <HomePicks />

      <section className="built" aria-labelledby="built-title">
        <h2 id="built-title">
          Player Version. <br />
          <span>Built different.</span>
        </h2>
        <Link className="built-photo" href="/jerseys/chelsea-away-26-27/">
          <img
            src="/assets/products/chelsea-away-26-27-studio-800.webp"
            srcSet="/assets/products/chelsea-away-26-27-studio-400.webp 400w, /assets/products/chelsea-away-26-27-studio-600.webp 600w, /assets/products/chelsea-away-26-27-studio-800.webp 800w, /assets/products/chelsea-away-26-27-studio-1060.webp 1060w"
            sizes="(min-width:900px) 42vw, 100vw"
            width={1060}
            height={1325}
            alt="Chelsea Away 26/27 jersey"
            loading="lazy"
            decoding="async"
            className="cut"
            data-initials="CA"
          />
        </Link>
        <div className="built-text">
          <p>Relicz99 specialises in Player Version jerseys. They generally have a slimmer, athletic cut than Fan Versions, with lightweight construction and match-inspired details.</p>
          <a className="btn btn-gold caps" href="#player-vs-fan">
            Understand the difference
            <IconArrow />
          </a>
        </div>
      </section>

      <section className="block compare" id="player-vs-fan" tabIndex={-1} aria-labelledby="pvf-title">
        <CompareBlock />
      </section>

      {indiaItems.length ? (
        <section className="india" data-india aria-labelledby="india-title">
          <PreviewIndia items={indiaItems} backIndex={indiaBack} />
        </section>
      ) : null}

      {awayItems.length ? (
        <HomeCollectionRail
          title={String(away.collection?.collection_name || 'Away days')}
          slug="away-days"
          products={awayItems}
          titleId="away-title"
        />
      ) : null}

      <section className="teams" id="teams" aria-labelledby="teams-title">
        <div className="teams-list">
          <h2 id="teams-title">Find your team</h2>
          <ul data-teams>
            {teams.map((t) => (
              <li key={t}>
                <Link href={'/jerseys/?team=' + encodeURIComponent(t)}>{t}</Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="block how" id="how">
        <HowBlock />
      </section>

      <section className="ask">
        <div>
          <h2 className="big">Can’t find your jersey?</h2>
          <p>Tell us the team, player or design you want and we’ll help you find it.</p>
          <a
            className="btn"
            href={'https://wa.me/' + storeConfig.whatsappNumber}
            target="_blank"
            rel="noopener noreferrer"
          >
            Ask on WhatsApp
            <IconArrow />
          </a>
        </div>
        <a className="ask-social" href="https://www.instagram.com/relicz99goa" target="_blank" rel="noopener noreferrer">
          <span>Follow us on Instagram</span>
          <strong>@relicz99goa</strong>
        </a>
      </section>
    </>
  );
}

function CompareBlock() {
  return (
    <>
      <div className="compare-text">
        <h2 className="big" id="pvf-title">
          Player vs Fan Version
        </h2>
        <VersusNote />
        <OpenSizeGuideButton />
      </div>
      <VersusColumns />
    </>
  );
}

function VersusNote() {
  return (
    <div className="versus-note">
      <p>These are general differences. Specifications vary by manufacturer, season and model.</p>
      <p>
        <strong>Player Version describes a style of jersey, not who made it.</strong> Some are authenticated by the manufacturer. Others are made independently and inspired by the Player Version design. Ask us which applies before you order.
      </p>
    </div>
  );
}

function VersusColumns() {
  return (
    <div className="versus">
      <div className="versus-col player">
        <h3>Player Version</h3>
        <svg className="fit-shape" viewBox="0 0 200 180" aria-hidden="true">
          <path d="M76 14 42 28 22 74l24 12 13-20c4 26 6 48 2 104h78c-4-56-2-78 2-104l13 20 24-12-20-46-34-14c-10 13-38 13-48 0Z" />
        </svg>
        <dl>
          <div>
            <dt>Fit</dt>
            <dd>Slimmer and athletic, designed around an athletic silhouette.</dd>
          </div>
          <div>
            <dt>Build</dt>
            <dd>Lightweight, performance-oriented construction.</dd>
          </div>
          <div>
            <dt>Design</dt>
            <dd>Match-inspired design and detailing.</dd>
          </div>
        </dl>
      </div>
      <div className="versus-col fan">
        <h3>Fan Version</h3>
        <svg className="fit-shape" viewBox="0 0 200 180" aria-hidden="true">
          <path d="M74 14 34 28 6 82l28 16 14-20v92h104V78l14 20 28-16-28-54-40-14c-10 13-42 13-52 0Z" />
        </svg>
        <dl>
          <div>
            <dt>Fit</dt>
            <dd>Generally more relaxed.</dd>
          </div>
          <div>
            <dt>Build</dt>
            <dd>Typically different fabric and construction.</dd>
          </div>
          <div>
            <dt>Design</dt>
            <dd>Made mainly for supporters and everyday wear.</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

function PreviewIndia({ items, backIndex }: { items: CatalogProduct[]; backIndex: number }) {
  return (
    <>
      <div className="india-text">
        <h2 className="big" id="india-title">
          {indiaSectionTitle(items.length)}
        </h2>
        <ul data-india-list>
          {items.map((p) => (
            <li key={p.id}>
              <Link href={'/' + p.path}>
                <span>{p.kit || p.name}</span>
                <span>{money(p.price)}</span>
                <IconArrow />
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <div className="india-photos" data-india-photos>
        {items.map((p, i) => (
          <Link
            key={p.id}
            href={'/' + p.path}
            className={i === backIndex && items.length > 1 ? 'back' : 'front'}
            tabIndex={-1}
          >
            {p.image ? (
              <img
                src={p.image}
                sizes="(min-width:900px) 32vw, 60vw"
                alt={p.name + ' jersey'}
                loading="lazy"
                decoding="async"
                data-initials={initials(p.name)}
              />
            ) : (
              <div className="no-photo" role="img" aria-label={p.name + ', photo coming soon'}>
                <span>{initials(p.name)}</span>
              </div>
            )}
          </Link>
        ))}
      </div>
    </>
  );
}

function HowBlock() {
  return (
    <>
      <HowText />
      <figure className="slip">
        <div className="slip-photo">
          <img
            src="/assets/products/chelsea-away-26-27-studio-800.webp"
            srcSet="/assets/products/chelsea-away-26-27-studio-400.webp 400w, /assets/products/chelsea-away-26-27-studio-600.webp 600w, /assets/products/chelsea-away-26-27-studio-800.webp 800w, /assets/products/chelsea-away-26-27-studio-1060.webp 1060w"
            sizes="(min-width:1000px) 26vw, 45vw"
            width={1060}
            height={1325}
            alt=""
            loading="lazy"
            decoding="async"
            className="cut"
            data-initials="CA"
          />
        </div>
        <div className="slip-text">
          <figcaption>Your message, typed for you</figcaption>
          <p className="slip-name">Chelsea Away 26/27</p>
          <dl>
            <div>
              <dt>Size</dt>
              <dd>L</dd>
            </div>
            <div>
              <dt>Quantity</dt>
              <dd>1</dd>
            </div>
            <div>
              <dt>Price</dt>
              <dd>₹1,199</dd>
            </div>
            <div>
              <dt>Season</dt>
              <dd>26/27</dd>
            </div>
            <div>
              <dt>Version</dt>
              <dd>Player Version</dd>
            </div>
          </dl>
          <p className="slip-note">The jersey’s link is included, so we know exactly which one you want.</p>
        </div>
      </figure>
    </>
  );
}

function HowText() {
  return (
    <div className="how-text">
      <h2 className="big">Order in one message</h2>
      <ol>
        <li>
          <h3>Pick a jersey and size</h3>
          <p>Every jersey is listed in sizes S to XXL.</p>
        </li>
        <li>
          <h3>Send it on WhatsApp</h3>
          <p>Your order is already typed out. Just press send.</p>
        </li>
        <li>
          <h3>Talk to the store</h3>
          <p>
            We reply on {storeConfig.whatsappDisplay} to confirm availability and the details of your order.
          </p>
        </li>
      </ol>
      <p className="how-price">
        <HomePrices />
      </p>
    </div>
  );
}