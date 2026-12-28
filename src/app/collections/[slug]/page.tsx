import { CollectionGoneState, CollectionSingleView } from '@/components/CollectionsLive';
import { JsonLd } from '@/components/JsonLd';
import { queryCollectionPage } from '@/lib/exeqra-public';
import { SITE_URL } from '@/lib/store-config';
import type { Metadata } from 'next';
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

export default async function CollectionSlugPage({ params }: Props) {
  const { slug } = await params;
  if (!/^[a-z0-9][a-z0-9_-]{0,99}$/i.test(slug)) notFound();

  const data = await queryCollectionPage(slug, { page: 1, limit: 20 });
  if (data.notFound) return <CollectionGoneState />;

  const name = String(data.collection?.collection_name);
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'Collections', item: SITE_URL + 'collections/' },
      {
        '@type': 'ListItem',
        position: 3,
        name,
        item: SITE_URL + 'collections/' + slug + '/',
      },
    ],
  };

  return (
    <>
      <JsonLd data={breadcrumb} />
      <CollectionSingleView slug={slug} data={{ ...data, notFound: false }} crumbsBase="/collections/" />
    </>
  );
}