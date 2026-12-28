import { CollectionGridMore } from '@/components/CollectionGridMore';
import { collectionJerseyCount, pluralJerseys } from '@/lib/catalog-live';
import { initials } from '@/lib/format';
import type { LoadedCatalog } from '@/lib/exeqra-public';
import { safeURL, type queryCollectionPage } from '@/lib/exeqra-public';
import Link from 'next/link';

export function CollectionIndexGrid({ catalog }: { catalog: LoadedCatalog }) {
  const cols = catalog.collections.filter((c) => c.slug);
  return (
    <>
      <div className="list-top collection-top">
        <div className="list-title">
          <nav className="crumbs" aria-label="Breadcrumb">
            <ol>
              <li>
                <Link href="/">Home</Link>
              </li>
              <li>
                <span aria-current="page">Collections</span>
              </li>
            </ol>
          </nav>
          <h1 className="big" data-collection-name>
            Collections
          </h1>
          <p data-collection-text>
            {cols.length
              ? 'Curated sets of jerseys, picked in our store catalogue.'
              : 'No collections are open right now.'}
          </p>
        </div>
        <div className="collection-banner" data-collection-banner hidden />
      </div>
      <div className="collection">
        <div data-state="index">
          <div className="collections-grid" data-collections-index>
            {cols.map((c) => {
              const n = collectionJerseyCount(catalog.products, c.id);
              const cover = c.banner;
              return (
                <Link
                  key={c.slug}
                  className="collection-tile"
                  href={'/collections/?slug=' + encodeURIComponent(c.slug)}
                >
                  <div className="collection-tile-photo">
                    {cover ? (
                      <img
                        src={cover}
                        sizes="(min-width:900px) 32vw, (min-width:600px) 48vw, 100vw"
                        alt=""
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <div className="no-photo">
                        <span>{initials(c.name || c.slug)}</span>
                      </div>
                    )}
                  </div>
                  <div className="collection-tile-text">
                    <h2>{c.name || c.slug}</h2>
                    {c.description ? <p>{c.description}</p> : null}
                    <span className="collection-tile-count">{pluralJerseys(n)}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}

type CollectionData = Awaited<ReturnType<typeof queryCollectionPage>> & { notFound: false };

export function CollectionSingleView({
  slug,
  data,
  crumbsBase,
}: {
  slug: string;
  data: CollectionData;
  crumbsBase?: string;
}) {
  const name = String(data.collection?.collection_name || 'Collection');
  const description = String(data.collection?.description || '');
  const banner = safeURL(String(data.collection?.banner_image_url || ''));
  const total = data.total;
  const countText = total ? pluralJerseys(total) : 'No jerseys in this collection yet.';

  return (
    <>
      <div className="list-top collection-top">
        <div className="list-title">
          <nav className="crumbs" aria-label="Breadcrumb">
            <ol>
              <li>
                <Link href="/">Home</Link>
              </li>
              <li>
                <Link href={crumbsBase || '/collections/'}>Collections</Link>
              </li>
              <li>
                <span aria-current="page">{name}</span>
              </li>
            </ol>
          </nav>
          <h1 className="big" data-collection-name>
            {name}
          </h1>
          <p data-collection-text>{description}</p>
        </div>
        {banner ? (
          <div className="collection-banner" data-collection-banner>
            <img src={banner} alt="" />
          </div>
        ) : (
          <div className="collection-banner" data-collection-banner hidden />
        )}
      </div>
      <div className="collection">
        <div data-state="ready">
          <p className="collection-count" role="status" data-collection-count>
            {countText}
          </p>
          <CollectionGridMore
            slug={slug}
            initialProducts={data.products}
            initialTotal={total}
            initialPage={data.page ?? 1}
          />
        </div>
      </div>
    </>
  );
}

export function CollectionGoneState() {
  return (
  <>
    <div className="list-top collection-top">
      <div className="list-title">
        <nav className="crumbs" aria-label="Breadcrumb">
          <ol>
            <li>
              <Link href="/">Home</Link>
            </li>
            <li>
              <Link href="/collections/">Collections</Link>
            </li>
          </ol>
        </nav>
        <h1 className="big" data-collection-name>
          Collections
        </h1>
        <p data-collection-text />
      </div>
      <div className="collection-banner" data-collection-banner hidden />
    </div>
    <div className="collection">
      <div className="empty" data-state="gone">
        <h2>This collection isn’t open</h2>
        <p>It may have ended, or the link may be out of date. Every jersey we list is still in the shop.</p>
        <div className="ctas">
          <Link className="btn" href="/jerseys/">
            Shop all jerseys
          </Link>
          <Link className="btn btn-line" href="/collections/">
            See all collections
          </Link>
        </div>
      </div>
    </div>
  </>
  );
}