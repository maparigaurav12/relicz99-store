import { loadCatalog } from '@/lib/exeqra-public';
import { SITE_URL } from '@/lib/store-config';
import type { MetadataRoute } from 'next';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = SITE_URL.replace(/\/$/, '');
  const staticRoutes = ['', 'jerseys/', 'football/', 'cricket/', 'formula-1/', 'matchday-specials/', 'help/'];
  try {
    const catalog = await loadCatalog();
    const productUrls = catalog.products.filter((p) => p.hasPage).map((p) => 'jerseys/' + p.slug + '/');
    const collectionUrls = catalog.collections.map((c) => 'collections/' + c.slug + '/');
    return [...staticRoutes, ...productUrls, ...collectionUrls].map((path) => ({
      url: base + '/' + path.replace(/^\//, ''),
      changeFrequency: 'weekly' as const,
      priority: path === '' ? 1 : path.startsWith('jerseys/') ? 0.8 : 0.6,
    }));
  } catch {
    return staticRoutes.map((path) => ({
      url: base + '/' + path.replace(/^\//, ''),
      changeFrequency: 'weekly' as const,
      priority: 0.5,
    }));
  }
}