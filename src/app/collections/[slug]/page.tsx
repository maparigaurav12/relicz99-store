import { ProductGrid } from '@/components/ProductGrid';
import { JsonLd } from '@/components/JsonLd';
import { queryCollectionPage } from '@/lib/exeqra-public';
import { SITE_URL } from '@/lib/store-config';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = await queryCollectionPage(slug, { limit: 1 });
  if (page.notFound) return { title: 'Collection not found' };
  const title = String(page.collection?.collection_name || 'Collection');
  return {
    title,
    description: String(page.collection?.description || title),
    alternates: { canonical: SITE_URL + 'collections/' + slug + '/' },
  };
}

export default async function CollectionPage({ params, searchParams }: Props & { searchParams: Promise<{ page?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const pageNum = Math.max(1, Number(sp.page) || 1);
  const data = await queryCollectionPage(slug, { page: pageNum, limit: 20 });
  if (data.notFound) notFound();

  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'Collections', item: SITE_URL + 'collections/' },
      {
        '@type': 'ListItem',
        position: 3,
        name: String(data.collection?.collection_name),
        item: SITE_URL + 'collections/' + slug + '/',
      },
    ],
  };

  return (
    <>
      <JsonLd data={breadcrumb} />
      <div className="list-top">
        <nav className="crumbs" aria-label="Breadcrumb">
          <ol>
            <li>
              <Link href="/">Home</Link>
            </li>
            <li>
              <Link href="/collections/">Collections</Link>
            </li>
            <li>
              <span aria-current="page">{String(data.collection?.collection_name)}</span>
            </li>
          </ol>
        </nav>
        <h1 className="big">{String(data.collection?.collection_name)}</h1>
        {data.collection?.description ? <p>{String(data.collection.description)}</p> : null}
      </div>
      <ProductGrid products={data.products} />
    </>
  );
}