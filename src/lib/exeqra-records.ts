import type { AppSettings } from '@/lib/config';

export class ExeqraError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type ExeqraRecord = { id: string; data: Record<string, unknown> };

const PAGE = 100;
const MAX_PAGES = 10;

type CollectionKey = keyof AppSettings['exeqra']['collections'];

type FetchFn = typeof globalThis.fetch;

export function createExeqraRecords({
  baseUrl,
  ingestToken,
  collections,
  fetch: fetchImpl = globalThis.fetch,
}: {
  baseUrl: string;
  ingestToken: string;
  collections: AppSettings['exeqra']['collections'];
  fetch?: FetchFn;
}) {
  const fetch = fetchImpl;
  async function call(
    method: string,
    path: string,
    { query, body }: { query?: Record<string, string>; body?: unknown } = {},
  ) {
    if (!ingestToken) throw new ExeqraError(503, 'EXEQRA_INGEST_TOKEN isn’t set.');
    const url =
      baseUrl +
      '/api' +
      path +
      (query ? '?' + new URLSearchParams(query).toString() : '');
    let res: Response;
    let data: unknown;
    try {
      res = await fetch(url, {
        method,
        headers: {
          authorization: 'Bearer ' + ingestToken,
          accept: 'application/json',
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      data = await res.json().catch(() => null);
    } catch (e) {
      throw new ExeqraError(0, 'EXEQRA didn’t answer: ' + (e as Error).message);
    }
    if (res.status === 401 || res.status === 403) {
      throw new ExeqraError(res.status, 'EXEQRA refused EXEQRA_INGEST_TOKEN (' + res.status + '). It may have expired.');
    }
    if (!res.ok) {
      throw new ExeqraError(res.status, 'EXEQRA ' + method + ' ' + path + ' failed (' + res.status + ')');
    }
    return data;
  }

  const idOf = (name: CollectionKey) => collections[name];

  const normalize = (row: Record<string, unknown>): ExeqraRecord => {
    const id = String(row.id || row._id || row.record_id || '');
    const data =
      row.data && typeof row.data === 'object' && !Array.isArray(row.data)
        ? (row.data as Record<string, unknown>)
        : (row as Record<string, unknown>);
    return { id, data };
  };

  return {
    async list(
      name: CollectionKey,
      where: Record<string, string | string[]>,
      { ignoreCase = false }: { ignoreCase?: boolean } = {},
    ): Promise<ExeqraRecord[] | null> {
      const fold = (v: unknown) => (ignoreCase ? String(v).trim().toUpperCase() : String(v));
      const wanted = Object.entries(where).map(([k, v]) => [k, [v].flat()] as const);
      if (!wanted.length || wanted.some(([, v]) => !v.length || v.some((x) => typeof x !== 'string' || !x.trim()))) {
        throw new Error('list needs a value for every filter');
      }
      const collectionId = idOf(name);
      if (!collectionId) return null;

      const clause = ([field, vals]: readonly [string, string[]]) =>
        vals.length > 1 ? { field, op: 'in', value: vals } : { field, op: 'eq', value: vals[0] };
      const whereClause =
        wanted.length === 1 ? clause(wanted[0]) : { and: wanted.map(clause) };

      const records: ExeqraRecord[] = [];
      for (let page = 1; page <= MAX_PAGES; page++) {
        let r: { records?: unknown[] };
        try {
          r = (await call('POST', '/collections/' + encodeURIComponent(collectionId) + '/query', {
            body: { where: whereClause, page, limit: PAGE },
          })) as { records?: unknown[] };
        } catch (e) {
          if (e instanceof ExeqraError && e.status === 404) return null;
          throw e;
        }
        const batch = (Array.isArray(r?.records) ? r.records : [])
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
          .map(normalize);
        records.push(...batch);
        if (batch.length < PAGE) break;
      }
      return records.filter((r) =>
        wanted.every(([k, v]) => v.some((x) => fold(x) === fold(r.data?.[k] ?? ''))),
      );
    },

    async listAll(name: CollectionKey, { limit = PAGE }: { limit?: number } = {}): Promise<ExeqraRecord[]> {
      const pageSize = Math.min(PAGE, Math.max(1, limit));
      const collectionId = idOf(name);
      if (!collectionId) return [];
      const records: ExeqraRecord[] = [];
      for (let page = 1; page <= MAX_PAGES; page++) {
        let r: { records?: unknown[] };
        try {
          r = (await call('POST', '/collections/' + encodeURIComponent(collectionId) + '/query', {
            body: { page, limit: pageSize },
          })) as { records?: unknown[] };
        } catch (e) {
          if (e instanceof ExeqraError && e.status === 404) return [];
          throw e;
        }
        const batch = (Array.isArray(r?.records) ? r.records : [])
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
          .map(normalize);
        records.push(...batch);
        if (batch.length < pageSize) break;
      }
      return records;
    },

    create: async (name: CollectionKey, data: Record<string, unknown>) => {
      const collectionId = idOf(name);
      if (!collectionId) {
        throw new ExeqraError(404, 'EXEQRA has no "' + String(name) + '" collection');
      }
      try {
        const res = (await call('POST', '/collections/' + encodeURIComponent(collectionId) + '/records', {
          body: { data },
        })) as { record: Record<string, unknown> };
        return normalize(res.record);
      } catch (e) {
        if (e instanceof ExeqraError) throw e;
        throw new ExeqraError(0, 'EXEQRA create failed: ' + (e as Error).message);
      }
    },

    merge: async (name: CollectionKey, recordId: string, data: Record<string, unknown>) => {
      const collectionId = idOf(name);
      const res = (await call(
        'PATCH',
        '/collections/' + encodeURIComponent(collectionId) + '/records/' + encodeURIComponent(recordId) + '/merge',
        { body: { data } },
      )) as { record: Record<string, unknown> };
      return normalize(res.record);
    },

    async upsertBy(
      name: CollectionKey,
      uniqueField: string,
      data: Record<string, unknown>,
    ) {
      const key = data[uniqueField];
      if (typeof key !== 'string' || !key.trim()) throw new Error('upsertBy needs ' + uniqueField);
      const found = (await this.list(name, { [uniqueField]: key })) || [];
      if (found[0]) return this.merge(name, found[0].id, data);
      return this.create(name, data);
    },

    async upsertUser(record: Record<string, unknown>) {
      if (typeof record.firebase_uid !== 'string' || !record.firebase_uid.trim()) {
        throw new Error('upsertUser needs a firebase_uid');
      }
      return this.upsertBy('users', 'firebase_uid', record);
    },

    listLedger(firebaseUid: string) {
      return this.list('ledger', { firebase_uid: firebaseUid });
    },
  };
}

export type ExeqraDb = ReturnType<typeof createExeqraRecords>;