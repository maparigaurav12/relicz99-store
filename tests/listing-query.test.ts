// Pagination and API-side sorting for listing pages, checked against a stand-in EXEQRA public view.
import assert from 'node:assert/strict';
import test from 'node:test';
import { queryListing, listingFacets, countListing } from '@/lib/exeqra-public';

const calls: { view: string; body: Record<string, unknown> }[] = [];

globalThis.sessionStorage = {
  getItem: () => null,
  setItem: () => {},
  length: 0,
  clear: () => {},
  key: () => null,
  removeItem: () => {},
};

const viewFromUrl = (url: string) => decodeURIComponent(url.split('/views/')[1]?.split('/')[0] || '');

globalThis.fetch = async (url: RequestInfo | URL, init?: RequestInit) => {
  const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
  const u = String(url);
  const view = viewFromUrl(u);
  calls.push({ view, body });
  const records =
    view.includes('1e8adbc9f74d435e') || view === 'vw_categories'
      ? [{ data: { category_id: 'CAT-FOOTBALL', category_name: 'Football', slug: 'football' } }]
      : [];
  return new Response(
    JSON.stringify({
      records,
      page: body.page || 1,
      limit: body.limit,
      total: records.length,
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
};

const last = () => calls.at(-1)!.body;

test('listing pages ask for at most 20 jerseys, by page', async () => {
  await queryListing({ page: 1 });
  assert.equal(last().limit, 20);
  assert.equal(last().page, 1);
  await queryListing({ page: 2 });
  assert.equal(last().limit, 20);
  assert.equal(last().page, 2);
  await queryListing({ page: 3, limit: 50 });
  assert.equal(last().limit, 20, 'a larger limit is capped at 20');
  assert.equal(last().page, 3);
  assert.equal(last().offset, undefined);
});

test('every sort option is sent to EXEQRA', async () => {
  const want: Record<string, unknown> = {
    '': [{ field: 'display_order', dir: 'asc' }],
    new: [{ field: '_createdAt', dir: 'desc' }, { field: 'display_order', dir: 'asc' }],
    low: [{ field: 'selling_price', dir: 'asc' }, { field: 'display_order', dir: 'asc' }],
    high: [{ field: 'selling_price', dir: 'desc' }, { field: 'display_order', dir: 'asc' }],
    az: [{ field: 'product_name', dir: 'asc' }, { field: 'display_order', dir: 'asc' }],
  };
  for (const [sort, expected] of Object.entries(want)) {
    await queryListing({ sort, page: 1 });
    assert.deepEqual(last().sort, expected, 'sort ' + sort);
    assert.equal(last().page, 1);
    assert.ok(Number(last().limit) <= 20);
  }
});

test('filters and search become EXEQRA where clauses', async () => {
  await queryListing({
    q: 'india',
    filters: {
      sport: 'Cricket',
      teams: ['India'],
      kits: ['Home'],
      seasons: ['26/27'],
      colours: ['Blue'],
      prices: [1199],
      sizes: ['M'],
    },
  });
  const b = last();
  assert.equal(b.q, 'india');
  const and = (b.where as { and: Record<string, unknown>[] }).and;
  assert.ok(and.some((c) => c.field === 'sport' && c.value === 'Cricket'));
  assert.ok(and.some((c) => c.field === 'team_name' && c.op === 'in' && (c.value as string[])[0] === 'India'));
  assert.ok(and.some((c) => c.or && (c.or as { field: string; value: string }[]).some((k) => k.field === 'kit' && k.value === 'Home')));
  assert.ok(and.some((c) => c.field === 'season' && (c.value as string[])[0] === '26/27'));
  assert.ok(
    and.some(
      (c) => c.or && (c.or as { field: string; op: string; value: string }[]).some((k) => k.field === 'color' && k.op === 'eq' && k.value === 'Blue'),
    ),
  );
  assert.ok(and.some((c) => c.field === 'selling_price' && c.op === 'in' && (c.value as number[])[0] === 1199));
  assert.ok(
    and.some(
      (c) =>
        c.reverse === 'product_variants' &&
        ((c.some as { and: { value: string[] }[] }).and[0].value[0] === 'M'),
    ),
  );
});

test('facet reads and collection pages stay at 20 per request', async () => {
  const before = calls.length;
  await listingFacets({});
  assert.ok(calls.slice(before).every((c) => Number(c.body.limit) <= 20));
  await countListing({ sport: 'Football' });
  assert.equal(last().limit, 1);
});