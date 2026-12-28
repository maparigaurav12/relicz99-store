import { ProductDetailClient } from '@/app/jerseys/[slug]/ProductDetailClient';
import { ProductGallery } from '@/components/ProductGallery';
import { JsonLd } from '@/components/JsonLd';
import { ProductBackLink } from '@/components/ProductBackLink';
import { ProductGrid, RECENT_PHOTO_SIZES } from '@/components/ProductGrid';
import { ProductRecentlyViewed } from '@/components/ProductRecentlyViewed';
import { ProductReviewsSection } from '@/components/ProductReviewsSection';
import { catalogProduct, loadCatalog, queryProductDetail, queryListing, toMedia, toReviews } from '@/lib/exeqra-public';
import { productPageTitle, productShareImage } from '@/lib/product-meta';
import { SITE_URL, storeConfig } from '@/lib/store-config';
import { ProductSizeGuideLink } from '@/components/ProductSizeGuideLink';
import { waLink } from '@/lib/whatsapp';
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
  const title = productPageTitle(product);
  const description =
    product.shortDescription ||
    product.description ||
    title + ', ₹' + product.price + '. Sizes S to XXL. Order on WhatsApp.';
  const share = productShareImage(slug, product.image);
  return {
    title,
    description,
    alternates: { canonical: product.url },
    openGraph: {
      title,
      description,
      url: product.url,
      images: share ? [{ url: share }] : undefined,
    },
  };
}

export default async function JerseyProductPage({ params }: Props) {
  const { slug } = await params;
  const record = await queryProductDetail(slug).catch(() => null);
  if (!record) notFound();
  const product = catalogProduct(record);
  if (!product) notFound();

  const { list: reviews, total: reviewTotal } = toReviews(record);
  const media = toMedia(record);
  const related = await queryListing({
    filters: { sport: product.sport, teams: product.team ? [product.team] : [] },
    limit: 8,
  }).catch(() => ({ products: [] as typeof product[] }));

  const siblings = related.products.filter((p) => p.slug !== product.slug && p.team === product.team).slice(0, 6);
  // Live (js/live.js showRelated): same category and a different team first, then everything else, 4 jerseys.
  const catalogAll = await loadCatalog().catch(() => null);
  const pool = (catalogAll?.products || []).filter((p) => p.slug !== product.slug && p.hasPage !== false);
  const relatedOthers = [
    ...pool.filter((p) => p.category === product.category && p.team !== product.team),
    ...pool.filter((p) => p.category !== product.category || p.team === product.team),
  ].slice(0, 4);

  const sportPath =
    product.sport === 'Football'
      ? '/football/'
      : product.sport === 'Cricket'
        ? '/cricket/'
        : product.sport === 'Formula 1'
          ? '/formula-1/'
          : '/jerseys/';

  const questionWa = waLink(
    storeConfig.whatsappNumber,
    [
      'Hi! I have a question about this jersey:',
      '',
      'Product: ' + product.name,
      'Product Link: ' + product.url,
    ].join('\n'),
  );

  const productLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: productPageTitle(product).replace(/, [^,]+$/, ''),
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
            <ProductBackLink fallbackHref={sportPath} />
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
          <ProductGallery media={media} productName={product.name} fallbackImage={product.image} />
        </div>
        <ProductDetailClient product={product} siblings={siblings} />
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
            {product.sizes?.length ? (
              <div>
                <dt>Sizes</dt>
                <dd>{product.sizes.join(', ')}</dd>
              </div>
            ) : null}
          </dl>
        </div>
        <div>
          <h2>The fit</h2>
          <p>Player Version jerseys generally have a slimmer, athletic fit. If you like a more relaxed fit, consider sizing up.</p>
          <p>Fit varies by manufacturer, season and model.</p>
          <ProductSizeGuideLink />
        </div>
        <div>
          <h2>Your order</h2>
          <p>WhatsApp opens with your jersey, version, size, quantity and price typed out.</p>
          <p>Your order is confirmed only after you send the message and we reply.</p>
          <a className="link question" href={questionWa} target="_blank" rel="noopener noreferrer">
            Ask a question about this jersey
          </a>
        </div>
      </section>
      <ProductReviewsSection product={product} initial={reviews} total={reviewTotal} authRuntime={true} />
      {relatedOthers.length ? (
        <section className="block related" data-related>
          <h2 className="big">{siblings.length ? 'More jerseys' : 'You might also like'}</h2>
          <ProductGrid products={relatedOthers} className="grid four" photoSizes={RECENT_PHOTO_SIZES} />
        </section>
      ) : null}
      <ProductRecentlyViewed product={product} />
    </>
  );
}