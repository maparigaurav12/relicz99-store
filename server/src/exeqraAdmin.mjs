// The only code that talks to EXEQRA's private API. The token stays on this server.
export class ExeqraError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const same = s => String(s).toLowerCase().replace(/[\s_-]+/g, '-');
const PAGE = 100, MAX_PAGES = 10, RELIST = 60_000;

export function createExeqraAdmin({ baseUrl, token, workspaceId, collections, usersIngestUrl, usersIngestToken, fetch = globalThis.fetch, now = Date.now }) {
  async function call(method, path, { query, body } = {}) {
    const url = baseUrl + '/api' + path + (query ? '?' + new URLSearchParams(query) : '');
    let res, data;
    try {
      res = await fetch(url, { method, headers: { authorization: 'Bearer ' + token, 'x-workspace-id': workspaceId, accept: 'application/json', ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(8000) });
      data = await res.json().catch(() => null);
    } catch (e) { throw new ExeqraError(0, 'EXEQRA didn’t answer: ' + e.message); }
    if (res.status === 401 || res.status === 403) throw new ExeqraError(res.status, 'EXEQRA refused EXEQRA_API_TOKEN (' + res.status + '). It may have expired.');
    if (!res.ok) throw new ExeqraError(res.status, 'EXEQRA ' + method + ' ' + path + ' failed (' + res.status + ')');
    return data;
  }

  // Collections are named by slug in the settings, but EXEQRA's addresses need the id.
  let known = [], listedAt = -Infinity;
  async function idOf(name) {
    const wanted = collections[name], find = () => known.filter(c => c.id === wanted || same(c.slug) === same(wanted));
    let found = find();
    if (!found.length && now() - listedAt > RELIST) {
      const all = [];
      for (let page = 1; page <= MAX_PAGES; page++) {
        const r = await call('GET', '/collections', { query: { page, limit: PAGE } });
        all.push(...r.collections);
        if (all.length >= r.total || !r.collections.length) break;
      }
      known = all;
      listedAt = now();
      found = find();
    }
    if (found.length > 1) throw new ExeqraError(0, 'More than one EXEQRA collection is called "' + wanted + '". Put its id in the settings instead.');
    return found[0]?.id ?? null;
  }
  const at = async (name, rest = '') => {
    const id = await idOf(name);
    if (!id) throw new ExeqraError(404, 'EXEQRA has no "' + collections[name] + '" collection');
    return '/collections/' + encodeURIComponent(id) + '/records' + rest;
  };

  return {
    // Records whose fields equal `where` (a list means "one of"), or null when the collection doesn't exist yet.
    async list(name, where) {
      const wanted = Object.entries(where).map(([k, v]) => [k, [v].flat()]);
      if (!wanted.length || wanted.some(([, v]) => !v.length || v.some(x => typeof x !== 'string' || !x.trim()))) throw new Error('list("' + name + '") needs a value for every filter'); // EXEQRA ignores an empty filter and would return everyone's records
      const id = await idOf(name);
      if (!id) return null;
      const filters = JSON.stringify(wanted.map(([fieldKey, value]) => value.length > 1 ? { fieldKey, operator: 'in', value } : { fieldKey, operator: 'eq', value: value[0] }));
      const records = [];
      for (let page = 1; page <= MAX_PAGES; page++) {
        let r;
        try { r = await call('GET', '/collections/' + encodeURIComponent(id) + '/records', { query: { filters, page, limit: PAGE, sortField: 'id', sortDir: 'asc' } }); } catch (e) {
          if (e.status !== 404) throw e;
          known = [];
          return null;
        }
        records.push(...r.records);
        if (r.records.length < PAGE) break;
      }
      // EXEQRA compares text without upper and lower case, but Firebase ids that differ only in case are different people. So every record is checked again.
      return records.filter(r => wanted.every(([k, v]) => v.includes(r.data?.[k])));
    },
    create: async (name, data) => (await call('POST', await at(name), { body: { data } })).record,
    // EXEQRA replaces the whole record on PATCH, so the fields that aren't changing are sent back too.
    update: async (name, record, changes) => (await call('PATCH', await at(name, '/' + encodeURIComponent(record.id)), { body: { data: { ...record.data, ...changes } } })).record,

    // Workspace API tokens can only read, so Users records are written through the Users Collection Ingest,
    // which upserts by the unique firebase_uid and only changes the keys that are sent.
    async upsertUser(record) {
      if (typeof record?.firebase_uid !== 'string' || !record.firebase_uid.trim()) throw new Error('upsertUser needs a firebase_uid');
      if (!usersIngestUrl || !usersIngestToken) throw new ExeqraError(503, 'EXEQRA_USERS_INGEST_TOKEN isn’t set, so Users can’t be saved.');
      let res, data;
      try {
        res = await fetch(usersIngestUrl, { method: 'POST', headers: { authorization: 'Bearer ' + usersIngestToken, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ records: [record] }), redirect: 'error', signal: AbortSignal.timeout(8000) });
        data = await res.json().catch(() => null);
      } catch (e) { throw new ExeqraError(0, 'EXEQRA Users ingest didn’t answer: ' + e.name); }
      if (res.status === 401 || res.status === 403) throw new ExeqraError(res.status, 'EXEQRA refused the Users ingest token (' + res.status + '). It may have been regenerated.');
      if (!res.ok) throw new ExeqraError(res.status, 'EXEQRA Users ingest failed (' + res.status + ')');
      // Some ingest answers report per-record failures inside a 200.
      const failed = data && (data.success === false || data.ok === false || (Array.isArray(data.errors) && data.errors.length) || Number(data.failed) > 0 || Number(data.failedCount) > 0);
      if (failed) throw new ExeqraError(502, 'EXEQRA Users ingest didn’t save the record');
      return data;
    },

    // This shopper's Store Credit Ledger entries, or null when the ledger collection doesn't exist.
    listLedger(firebaseUid) { return this.list('ledger', { firebase_uid: firebaseUid }); }
  };
}
