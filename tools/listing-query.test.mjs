// Pagination and API-side sorting for listing pages, checked against a stand-in EXEQRA public view.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = { sizes: ['S', 'M', 'L', 'XL', 'XXL'], version: 'Player Version', siteUrl: 'https://relicz99.com/' };
const config = { baseUrl: 'https://api.exeqra.com', viewToken: '', views: { products: 'vw_products', categories: 'vw_categories', collections: 'vw_collections', collectionItems: 'vw_items' } };
globalThis.document = { getElementById: id => ({ textContent: JSON.stringify(id === 'exeqra' ? config : id === 'store' ? store : {}) }), documentElement: { dataset: { root: '../' } } };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {} };

const calls = [];
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body);
  const view = url.split('/views/')[1].split('/')[0];
  calls.push({ view, body });
  const records = view === 'vw_categories' ? [{ data: { category_id: 'CAT-FOOTBALL', category_name: 'Football', slug: 'football' } }] : [];
  return new Response(JSON.stringify({ records, page: body.page || 1, limit: body.limit, total: records.length }), { status: 200, headers: { 'content-type': 'application/json' } });
};

const api = await import('../js/exeqra.js');
const last = () => calls.at(-1).body;

test('listing pages ask for at most 20 jerseys, by page', async () => {
  await api.queryListing({ page: 1 });
  assert.equal(last().limit, 20);
  assert.equal(last().page, 1);
  await api.queryListing({ page: 2 });
  assert.equal(last().limit, 20);
  assert.equal(last().page, 2);
  await api.queryListing({ page: 3, limit: 50 });
  assert.equal(last().limit, 20, 'a larger limit is capped at 20');
  assert.equal(last().page, 3);
  assert.equal(last().offset, undefined);
});

test('every sort option is sent to EXEQRA', async () => {
  const want = {
    '': [{ field: 'display_order', dir: 'asc' }],
    new: [{ field: '_createdAt', dir: 'desc' }, { field: 'display_order', dir: 'asc' }],
    low: [{ field: 'selling_price', dir: 'asc' }, { field: 'display_order', dir: 'asc' }],
    high: [{ field: 'selling_price', dir: 'desc' }, { field: 'display_order', dir: 'asc' }],
    az: [{ field: 'product_name', dir: 'asc' }, { field: 'display_order', dir: 'asc' }]
  };
  for (const [sort, expected] of Object.entries(want)) {
    await api.queryListing({ sort, page: 1 });
    assert.deepEqual(last().sort, expected, 'sort ' + sort);
    assert.equal(last().page, 1);
    assert.ok(last().limit <= 20);
  }
});

test('filters and search become EXEQRA where clauses', async () => {
  await api.queryListing({ q: 'india', filters: { sport: 'Cricket', teams: ['India'], kits: ['Home'], seasons: ['26/27'], colours: ['Blue'], prices: ['1199'], sizes: ['M'] } });
  const b = last();
  assert.equal(b.q, 'india');
  const and = b.where.and;
  assert.ok(and.some(c => c.field === 'sport' && c.value === 'Cricket'));
  assert.ok(and.some(c => c.field === 'team_name' && c.op === 'in' && c.value[0] === 'India'));
  assert.ok(and.some(c => c.or && c.or.some(k => k.field === 'kit' && k.value === 'Home')));
  assert.ok(and.some(c => c.field === 'season' && c.value[0] === '26/27'));
  assert.ok(and.some(c => c.or && c.or.some(k => k.field === 'color' && k.op === 'eq' && k.value === 'Blue')));
  assert.ok(and.some(c => c.field === 'selling_price' && c.op === 'in' && c.value[0] === 1199));
  assert.ok(and.some(c => c.reverse === 'product_variants' && c.some.and[0].value[0] === 'M'));
});

test('facet reads and collection pages stay at 20 per request', async () => {
  const before = calls.length;
  await api.listingFacets({});
  assert.ok(calls.slice(before).every(c => c.body.limit <= 20));
  await api.countListing({ sport: 'Football' });
  assert.equal(last().limit, 1);
});
