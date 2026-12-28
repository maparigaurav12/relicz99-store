'use server';

import { queryCollectionPage } from '@/lib/exeqra-public';

export async function loadMoreCollectionProducts(slug: string, page: number) {
  return queryCollectionPage(slug, { page, limit: 20 });
}