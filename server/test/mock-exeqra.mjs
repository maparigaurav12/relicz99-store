// Stand-in for EXEQRA's private collection API, for tests only. It copies the behaviour that matters here:
// text filters ignore case, unreadable filters are dropped, PATCH replaces the whole record, and unique values clash with 409.
import { randomUUID } from 'node:crypto';

export const TOKEN = 'test-vendor-token', WORKSPACE = 'ws-test';
export const INGEST_TOKEN = 'test-users-ingest-token', INGEST_PATH = '/api/ingest/collections/ck_6eb168cf05cdbb27';
// The ids the server uses by default now.
const IDS = { users: 'cmy4rvhm500bgqp07qku6jauo', ledger: 'cmy4ryatf00c4qp07lbneitxc', orders: 'cmy4e8iy200b7on07yx9ux0ni', order_items: 'cmy4eayoq00cdon07vqd9gg8g' };
const UNIQUE = { users: ['firebase_uid', 'referral_code'], ledger: ['entry_id'], product_reviews: ['review_id'], review_media: ['media_id'], orders: ['order_id'], products: ['product_id', 'slug'] };
const fold = v => v === null || v === undefined ? '' : String(v).trim().toLowerCase();

export function createMockExeqra(seed) {
  const tables = new Map(), calls = [], state = { fail: 0 };
  const row = data => ({ id: randomUUID(), data, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
  for (const [slug, rows] of Object.entries(seed)) tables.set(IDS[slug] || 'id-' + slug, { slug, rows: rows.map(row) });
  const json = (status, body) => Response.json(body, { status });

  async function handle(request) {
    const url = new URL(request.url), q = url.searchParams;
    calls.push({ method: request.method, path: url.pathname, query: url.search, authorization: request.headers.get('authorization'), ...((url.pathname === INGEST_PATH || request.method === 'POST') && { body: await request.clone().json().catch(() => null) }) });
    if (state.fail) return json(state.fail, { error: 'boom' });
    if (url.pathname === INGEST_PATH) { // Users Collection Ingest: upsert by firebase_uid, merging only the keys sent
      if (request.method !== 'POST') return json(405, { error: 'method' });
      if (request.headers.get('authorization') !== 'Bearer ' + INGEST_TOKEN) return json(401, { error: 'Unauthorized' });
      const table = [...tables.values()].find(t => t.slug === 'users');
      if (!table) return json(404, { error: 'Not found' });
      const { records } = await request.json();
      for (const rec of records) {
        if (!rec.firebase_uid) return json(400, { error: 'firebase_uid required' });
        const existing = table.rows.find(r => r.data.firebase_uid === rec.firebase_uid);
        if (existing) existing.data = { ...existing.data, ...rec }; else table.rows.push(row({ ...rec }));
      }
      return json(200, { success: true, upserted: records.length });
    }
    if (request.headers.get('authorization') !== 'Bearer ' + TOKEN) return json(401, { error: 'Unauthorized' });
    if (request.headers.get('x-workspace-id') !== WORKSPACE) return json(400, { error: 'Workspace context required (X-Workspace-Id)' });
    if (url.pathname === '/api/collections') return json(200, { collections: [...tables].map(([id, t]) => ({ id, slug: t.slug })), total: tables.size, page: 1, limit: 100 });
    const [, id, recordId] = /^\/api\/collections\/([^/]+)\/records(?:\/([^/]+))?$/.exec(url.pathname) || [], table = tables.get(id);
    if (!table) return json(404, { error: 'Not found' });
    const clash = (data, except) => (UNIQUE[table.slug] || []).find(k => fold(data[k]) && table.rows.some(r => r.id !== except && fold(r.data[k]) === fold(data[k])));

    if (request.method === 'GET') {
      let filters;
      try { filters = JSON.parse(q.get('filters')) || []; } catch { filters = []; }
      const found = table.rows.filter(r => filters.every(f => !fold(f.value) || [f.value].flat().map(fold).includes(fold(r.data[f.fieldKey]))));
      const page = Number(q.get('page')) || 1, limit = Math.min(100, Number(q.get('limit')) || 25);
      return json(200, { collection: { id, slug: table.slug }, records: found.slice((page - 1) * limit, page * limit), total: found.length, page, limit });
    }
    if (table.slug === 'users' || table.slug === 'ledger') return json(403, { error: 'Workspace tokens are read-only' });
    const { data } = await request.json();
    if (request.method === 'POST') {
      if (clash(data)) return json(409, { error: 'A record with this ' + clash(data) + ' already exists' });
      const record = row(data);
      table.rows.push(record);
      return json(201, { record });
    }
    const record = table.rows.find(r => r.id === recordId);
    if (!record) return json(404, { error: 'Not found' });
    if (clash(data, record.id)) return json(409, { error: 'exists' });
    record.data = data;
    return json(200, { record });
  }
  return { handle, calls, state, rows: slug => [...tables.values()].find(t => t.slug === slug)?.rows.map(r => r.data) };
}
