import { CollectionGoneState, CollectionIndexGrid, CollectionSingleView } from '@/components/CollectionsLive';
import { loadCatalog, queryCollectionPage } from '@/lib/exeqra-public';
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Collections',
  robots: { index: false },
};

export default async function CollectionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const slugRaw = typeof sp.slug === 'string' ? sp.slug : Array.isArray(sp.slug) ? sp.slug[0] : '';
  const slug = slugRaw.trim();

  if (slug) {
    if (!/^[a-z0-9][a-z0-9_-]{0,99}$/i.test(slug)) {
      return <CollectionGoneState />;
    }
    try {
      const data = await queryCollectionPage(slug, { page: 1, limit: 20 });
      if (data.notFound) return <CollectionGoneState />;
      return <CollectionSingleView slug={slug} data={{ ...data, notFound: false }} />;
    } catch {
      return <CollectionFailedState />;
    }
  }

  try {
    const catalog = await loadCatalog();
    return <CollectionIndexGrid catalog={catalog} />;
  } catch {
    return <CollectionFailedState />;
  }
}

function CollectionFailedState() {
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
          <p data-collection-text />
        </div>
        <div className="collection-banner" data-collection-banner hidden />
      </div>
      <div className="collection">
        <div className="empty" data-state="failed">
          <h2>Collections didn’t load</h2>
          <p>Check your connection and try again, or see every jersey we list.</p>
          <div className="ctas">
            <Link className="btn" href="/collections/" data-collection-retry>
              Try again
            </Link>
            <Link className="btn btn-line" href="/jerseys/">
              Shop all jerseys
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}