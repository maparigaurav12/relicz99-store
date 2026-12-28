// Stand-in for EXEQRA's private Records API, for tests only.
import { randomUUID } from 'node:crypto';

export const INGEST_TOKEN = 'test-ingest-token';
export const TOKEN = INGEST_TOKEN;

const IDS: Record<string, string> = {
  users: 'cmy4rvhm500bgqp07qku6jauo',
  ledger: 'cmy4ryatf00c4qp07lbneitxc',
  orders: 'cmy4e8iy200b7on07yx9ux0ni',
  order_items: 'cmy4eayoq00cdon07vqd9gg8g',
  products: 'cmy4alygq004mqo07102qdgv2',
  coupons: 'cmy4h35jz003fqp073oemhzis',
  matchdayCampaigns: 'cmy5mok1q00hoqp07rxv57pp0',
  matchdayProducts: 'cmy6785kr00l2qp07kh27x3tk',
  product_reviews: 'product_reviews',
  review_media: 'review_media',
  product_variants: 'cmy4db3660087on07hku1iv39',
  variants: 'cmy4db3660087on07hku1iv39',
  creators: 'cmy4h0vk4002jqp07flvtpdex',
};

const UNIQUE: Record<string, string[]> = {
  users: ['firebase_uid', 'referral_code'],
  ledger: ['entry_id'],
  product_reviews: ['review_id'],
  review_media: ['media_id'],
  orders: ['order_id', 'order_number'],
  order_items: ['order_item_id'],
  products: ['product_id', 'slug'],
  coupons: ['coupon_id', 'code'],
  creators: ['creator_id'],
  matchdayCampaigns: ['campaign_id', 'slug'],
  matchdayProducts: ['mapping_id'],
};

const fold = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim().toLowerCase());

type Row = { id: string; data: Record<string, unknown>; createdAt: string; updatedAt: string };
type Table = { slug: string; rows: Row[] };

export type MockCall = {
  method: string;
  path: string;
  query: string;
  authorization: string | null;
  body?: unknown;
};

function matchesWhere(data: Record<string, unknown>, where: unknown): boolean {
  if (!where || typeof where !== 'object') return true;
  const w = where as Record<string, unknown>;
  if (w.field) {
    const v = data[String(w.field)];
    const op = String(w.op || 'eq');
    if (op === 'eq') return fold(v) === fold(w.value);
    if (op === 'in') return [w.value].flat().map(fold).includes(fold(v));
    if (op === 'gt') return Number(v) > Number(w.value);
    return false;
  }
  if (Array.isArray(w.and)) return w.and.every((x) => matchesWhere(data, x));
  if (Array.isArray(w.or)) return w.or.some((x) => matchesWhere(data, x));
  return true;
}

export function createMockExeqra(seed: Record<string, Record<string, unknown>[]>) {
  const tables = new Map<string, Table>();
  const calls: MockCall[] = [];
  const state = { fail: 0 };

  const row = (data: Record<string, unknown>): Row => ({
    id: randomUUID(),
    data,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  for (const [slug, rows] of Object.entries(seed)) {
    tables.set(IDS[slug] || 'id-' + slug, {
      slug,
      rows: rows.map((r) => row(r)),
    });
  }

  const json = (status: number, body: unknown) => Response.json(body, { status });

  const clash = (table: Table, data: Record<string, unknown>, except?: string) =>
    (UNIQUE[table.slug] || []).find(
      (k) => fold(data[k]) && table.rows.some((r) => r.id !== except && fold(r.data[k]) === fold(data[k])),
    );

  async function handle(request: Request) {
    const url = new URL(request.url);
    const q = url.searchParams;
    const needsBody =
      request.method === 'POST' ||
      request.method === 'PATCH' ||
      request.method === 'PUT' ||
      url.pathname.endsWith('/query');
    calls.push({
      method: request.method,
      path: url.pathname,
      query: url.search,
      authorization: request.headers.get('authorization'),
      ...(needsBody ? { body: await request.clone().json().catch(() => null) } : {}),
    });

    if (state.fail) return json(state.fail, { error: 'boom' });
    if (request.headers.get('authorization') !== 'Bearer ' + INGEST_TOKEN) {
      return json(401, { error: 'Unauthorized' });
    }

    if (url.pathname === '/api/collections') {
      return json(200, {
        collections: [...tables].map(([id, t]) => ({ id, slug: t.slug })),
        total: tables.size,
        page: 1,
        limit: 100,
      });
    }

    const queryMatch = /^\/api\/collections\/([^/]+)\/query$/.exec(url.pathname);
    if (queryMatch && request.method === 'POST') {
      const id = queryMatch[1];
      const table = tables.get(id);
      if (!table) return json(404, { error: 'Not found' });
      const body = (await request.json()) as { where?: unknown; page?: number; limit?: number };
      const found = table.rows.filter((r) => matchesWhere(r.data, body.where));
      const page = Number(body.page) || 1;
      const limit = Math.min(100, Number(body.limit) || 25);
      const records = found.slice((page - 1) * limit, page * limit).map((r) => ({
        id: r.id,
        data: r.data,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }));
      return json(200, { collection: { id, slug: table.slug }, records, total: found.length, page, limit });
    }

    const mergeMatch = /^\/api\/collections\/([^/]+)\/records\/([^/]+)\/merge$/.exec(url.pathname);
    if (mergeMatch && request.method === 'PATCH') {
      const table = tables.get(mergeMatch[1]);
      if (!table) return json(404, { error: 'Not found' });
      const record = table.rows.find((r) => r.id === mergeMatch[2]);
      if (!record) return json(404, { error: 'Not found' });
      const { data } = (await request.json()) as { data: Record<string, unknown> };
      if (clash(table, { ...record.data, ...data }, record.id)) return json(409, { error: 'exists' });
      record.data = { ...record.data, ...data };
      record.updatedAt = new Date().toISOString();
      return json(200, { record });
    }

    const recMatch = /^\/api\/collections\/([^/]+)\/records(?:\/([^/]+))?$/.exec(url.pathname);
    const id = recMatch?.[1];
    const recordId = recMatch?.[2];
    const table = id ? tables.get(id) : undefined;
    if (!table) return json(404, { error: 'Not found' });

    if (request.method === 'GET') {
      let filters: { fieldKey: string; value: unknown }[] = [];
      try {
        filters = JSON.parse(q.get('filters') || '[]') || [];
      } catch {
        filters = [];
      }
      const found = table.rows.filter((r) =>
        filters.every((f) => !fold(f.value) || [f.value].flat().map(fold).includes(fold(r.data[f.fieldKey]))),
      );
      const page = Number(q.get('page')) || 1;
      const limit = Math.min(100, Number(q.get('limit')) || 25);
      return json(200, {
        collection: { id, slug: table.slug },
        records: found.slice((page - 1) * limit, page * limit),
        total: found.length,
        page,
        limit,
      });
    }

    if (request.method === 'POST' && !recordId) {
      const { data } = (await request.json()) as { data: Record<string, unknown> };
      if (clash(table, data)) {
        return json(409, { error: 'A record with this ' + clash(table, data) + ' already exists' });
      }
      const record = row(data);
      table.rows.push(record);
      return json(201, { record });
    }

    if (request.method === 'PATCH' && recordId) {
      const record = table.rows.find((r) => r.id === recordId);
      if (!record) return json(404, { error: 'Not found' });
      const { data } = (await request.json()) as { data: Record<string, unknown> };
      if (clash(table, data, record.id)) return json(409, { error: 'exists' });
      record.data = data;
      record.updatedAt = new Date().toISOString();
      return json(200, { record });
    }

    return json(405, { error: 'method' });
  }

  return {
    handle,
    calls,
    state,
    rows: (slug: string) =>
      [...tables.values()].find((t) => t.slug === slug)?.rows.map((r) => r.data) as Record<string, unknown>[] | undefined,
  };
}