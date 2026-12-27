import { JsonLd } from '@/components/JsonLd';
import { ProductGrid } from '@/components/ProductGrid';
import { IconArrow } from '@/components/icons';
import {
  loadCatalog,
  queryCollectionPage,
  queryNavCategories,
} from '@/lib/exeqra-public';
import { storeConfig } from '@/lib/store-config';
import { money } from '@/lib/format';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  let catalog;
  let collection;
  let away;
  let categories;
  try {
    [catalog, collection, away, categories] = await Promise.all([
      loadCatalog(),
      queryCollectionPage('26-27-club-jerseys', { limit: 8 }),
      queryCollectionPage('away-days', { limit: 8 }),
      queryNavCategories().then((r) => r.records),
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
  const sports = categories
    .map((r) => r.data)
    .filter((c) => !c.parent_category_id)
    .slice(0, 3);

  const india = catalog.products.filter((p) => p.team === 'India').slice(0, 3);
  const teams = [...new Set(catalog.products.filter((p) => p.sport === 'Football').map((p) => p.team))].sort().slice(0, 12);

  return (
    <>
      <section className="hero" id="home">
        <h1>
          Wear <br />
          your game
        </h1>
        <div className="lineup" data-hero aria-label="Featured jerseys">
          {catalog.products
            .filter((p) => p.flags.featured)
            .slice(0, 5)
            .map((p) => (
              <Link key={p.id} href={'/jerseys/' + p.slug + '/'} className="hero-card">
                <img src={p.image} alt="" loading="lazy" className="cut" />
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
          {sports.map((s) => {
            const slug = String(s.category_name || '').toLowerCase().replace(/\s+/g, '-');
            const href = slug.includes('formula') ? '/formula-1/' : '/' + slug + '/';
            const count = catalog.products.filter((p) => p.sport === s.category_name).length;
            return (
              <Link key={String(s.category_id)} className="sport" href={href}>
                <div className="sport-text">
                  <h3>{String(s.category_name)}</h3>
                  <p>{count} jerseys</p>
                </div>
                {s.category_image_url ? (
                  <div className="sport-photo">
                    <img src={String(s.category_image_url)} alt="" loading="lazy" />
                  </div>
                ) : null}
              </Link>
            );
          })}
        </div>
      </section>

      {!collection.notFound ? (
        <section className="block season" id="collection">
          <div className="head">
            <h2 className="big">{String(collection.collection?.collection_name || 'Collection')}</h2>
            <Link className="more" href={'/collections/' + collection.collection?.slug + '/'}>
              See all
              <IconArrow />
            </Link>
          </div>
          <ProductGrid products={collection.products} className="grid lead" />
        </section>
      ) : null}

      <section className="built" aria-labelledby="built-title">
        <h2 id="built-title">
          Player Version. <br />
          <span>Built different.</span>
        </h2>
        <Link className="built-photo" href="/jerseys/chelsea-away-26-27/">
          <img src="/assets/products/chelsea-away-26-27-studio-800.webp" alt="Chelsea Away 26/27 jersey" loading="lazy" className="cut" />
        </Link>
        <div className="built-text">
          <p>Relicz99 specialises in Player Version jerseys. They generally have a slimmer, athletic cut than Fan Versions, with lightweight construction and match-inspired details.</p>
          <a className="btn btn-gold caps" href="#player-vs-fan">
            Understand the difference
            <IconArrow />
          </a>
        </div>
      </section>

      <section className="block compare" id="player-vs-fan">
        <CompareBlock />
      </section>

      <section className="india" aria-labelledby="india-title">
        <PreviewIndia products={india} />
      </section>

      {!away.notFound ? (
        <section className="away">
          <PreviewAway collection={away} />
        </section>
      ) : null}

      <section className="teams" id="teams">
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
        <HowBlock minPrice={minPrice} />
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
        <h2 className="big">Player vs Fan Version</h2>
        <VersusNote />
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
        <p>Slimmer athletic fit, lightweight build, match-inspired design.</p>
      </div>
      <div className="versus-col fan">
        <h3>Fan Version</h3>
        <p>More relaxed fit for everyday supporter wear.</p>
      </div>
    </div>
  );
}

function PreviewIndia({ products }: { products: Awaited<ReturnType<typeof loadCatalog>>['products'] }) {
  return (
    <>
      <div className="india-text">
        <h2 className="big" id="india-title">
          One India, every format
        </h2>
        <ul>
          {products.map((p) => (
            <li key={p.id}>
              <Link href={'/jerseys/' + p.slug + '/'}>{p.name}</Link>
            </li>
          ))}
        </ul>
      </div>
      <div className="india-photos">
        {products.map((p) => (
          <img key={p.id} src={p.image} alt="" loading="lazy" className="cut" />
        ))}
      </div>
    </>
  );
}

function PreviewAway({
  collection,
}: {
  collection: Awaited<ReturnType<typeof queryCollectionPage>>;
}) {
  return (
    <>
      <div className="away-text">
        <h2 className="big">{String(collection.collection?.collection_name || 'Away days')}</h2>
        <Link className="more" href={'/collections/' + collection.collection?.slug + '/'}>
          See all
          <IconArrow />
        </Link>
      </div>
      <div className="rail strip">
        {collection.products.map((p) => (
          <Link key={p.id} href={'/jerseys/' + p.slug + '/'} className="card rail-card">
            <img src={p.image} alt="" loading="lazy" />
            <span>{p.name}</span>
          </Link>
        ))}
      </div>
    </>
  );
}

function HowBlock({ minPrice }: { minPrice: number }) {
  return (
    <>
      <HowText minPrice={minPrice} />
      <figure className="slip">
        <img src="/assets/products/chelsea-away-26-27-studio-800.webp" alt="" loading="lazy" className="cut" />
      </figure>
    </>
  );
}

function HowText({ minPrice }: { minPrice: number }) {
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
          <p>We reply on {storeConfig.whatsappDisplay} to confirm availability and the details of your order.</p>
        </li>
      </ol>
      <p className="how-price">Jerseys from {money(minPrice)}.</p>
    </div>
  );
}