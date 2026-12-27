import { ProductDetailClient } from '@/app/jerseys/[slug]/ProductDetailClient';
import { JsonLd } from '@/components/JsonLd';
import { ProductGrid } from '@/components/ProductGrid';
import { catalogProduct, queryProductDetail, queryListing, toMedia } from '@/lib/exeqra-public';
import { SITE_URL } from '@/lib/store-config';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const record = await queryProductDetail(slug).catch(() => null);
  if (!record) return { title: 'Jersey not found' };
  const product = catalogProduct(record);
  if (!product) return { title: 'Jersey not found' };
  const description = product.shortDescription || product.description || product.name + ', ' + product.version;
  return {
    title: product.name + ', ' + product.version,
    description,
    alternates: { canonical: product.url },
    openGraph: {
      type: 'website',
      title: product.name,
      description,
      url: product.url,
      images: product.image ? [{ url: product.image }] : undefined,
    },
  };
}

export default async function JerseyProductPage({ params }: Props) {
  const { slug } = await params;
  const record = await queryProductDetail(slug).catch(() => null);
  if (!record) notFound();
  const product = catalogProduct(record);
  if (!product) notFound();

  const media = toMedia(record);
  const related = await queryListing({
    filters: { sport: product.sport, teams: product.team ? [product.team] : [] },
    limit: 5,
  }).catch(() => ({ products: [] as typeof product[] }));

  const sportPath =
    product.sport === 'Football'
      ? '/football/'
      : product.sport === 'Cricket'
        ? '/cricket/'
        : product.sport === 'Formula 1'
          ? '/formula-1/'
          : '/jerseys/';

  const productLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    sku: product.sku || 'R99-' + product.id,
    image: media.map((m) => m.src).filter(Boolean),
    description: product.shortDescription || product.description,
    category: product.category,
    color: product.colour,
    size: product.sizes,
    url: product.url,
    offers: {
      '@type': 'Offer',
      url: product.url,
      price: String(product.price),
      priceCurrency: 'INR',
      seller: { '@id': SITE_URL + '#store', '@type': 'Organization', name: 'Relicz99' },
    },
  };

  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: product.sport || product.category, item: SITE_URL.replace(/\/$/, '') + sportPath },
      { '@type': 'ListItem', position: 3, name: product.name, item: product.url },
    ],
  };

  return (
    <>
      <JsonLd data={[productLd, breadcrumb]} />
      <div className="pdp">
        <div className="stage">
          <div className="pdp-top">
            <nav className="crumbs" aria-label="Breadcrumb">
              <ol>
                <li>
                  <Link href="/">Home</Link>
                </li>
                <li>
                  <Link href={sportPath}>{product.sport || product.category}</Link>
                </li>
                <li>
                  <span aria-current="page">{product.name}</span>
                </li>
              </ol>
            </nav>
          </div>
          <div className="gallery">
            {(media.length ? media : [{ src: product.image, alt: product.name }]).map((m, i) => (
              <div key={i} className="shot">
                <img src={m.src} alt={m.alt || product.name} fetchPriority={i === 0 ? 'high' : undefined} loading={i === 0 ? 'eager' : 'lazy'} className="cut" />
              </div>
            ))}
          </div>
        </div>
        <ProductDetailClient product={product} />
      </div>
      <section className="facts" aria-label="Details">
        <div>
          <h2>The jersey</h2>
          {product.description ? <p>{product.description}</p> : null}
          <dl>
            {product.team ? (
              <div>
                <dt>Team</dt>
                <dd>{product.team}</dd>
              </div>
            ) : null}
            {product.season ? (
              <div>
                <dt>Season</dt>
                <dd>{product.season}</dd>
              </div>
            ) : null}
            {product.version ? (
              <div>
                <dt>Version</dt>
                <dd>{product.version}</dd>
              </div>
            ) : null}
            {product.colour ? (
              <div>
                <dt>Colour</dt>
                <dd>{product.colour}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      </section>
      {related.products.filter((p) => p.slug !== product.slug).length ? (
        <section className="block related">
          <h2 className="big">You might also like</h2>
          <ProductGrid products={related.products.filter((p) => p.slug !== product.slug).slice(0, 4)} className="grid four" />
        </section>
      ) : null}
    </>
  );
}