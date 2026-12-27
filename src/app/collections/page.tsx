import { loadCatalog, queryCollectionPage } from '@/lib/exeqra-public';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Collections',
  robots: { index: false },
};

export default async function CollectionsIndex({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const slug = typeof sp.slug === 'string' ? sp.slug : Array.isArray(sp.slug) ? sp.slug[0] : '';
  if (slug) redirect('/collections/' + encodeURIComponent(slug) + '/');

  const catalog = await loadCatalog();
  return (
    <section className="block">
      <h1 className="big">Collections</h1>
      <ul className="collections-list">
        {catalog.collections.map((c) => (
          <li key={c.slug}>
            <Link href={'/collections/' + c.slug + '/'}>
              <h2>{c.name}</h2>
              {c.description ? <p>{c.description}</p> : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}