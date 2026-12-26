// Errors, allowed origins, request bodies and rate limits.
export class HttpError extends Error {
  constructor(status, code, message, fields) { super(message); Object.assign(this, { status, code, fields }); }
}

export const originAllowed = (origin, allowed) => allowed.some(a => a.endsWith(':*')
  ? origin === a.slice(0, -2) || (origin.startsWith(a.slice(0, -1)) && /^\d+$/.test(origin.slice(a.length - 1)))
  : origin === a);

const MAX_BODY = 32 * 1024;
export async function readJSON(request) {
  if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) throw new HttpError(415, 'not_json', 'Send JSON.');
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body || []) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, 'too_large', 'That’s too much text.');
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { throw new HttpError(400, 'bad_json', 'The request couldn’t be read.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'bad_json', 'The request couldn’t be read.');
  return body;
}

// Counted in memory, so each running copy of the server keeps its own count.
export function createLimiter(max, windowMs = 60_000, now = Date.now) {
  const seen = new Map();
  return key => {
    const t = now();
    if (seen.size > 10_000) for (const [k, v] of seen) if (v.until <= t) seen.delete(k);
    let entry = seen.get(key);
    if (!entry || entry.until <= t) seen.set(key, entry = { count: 0, until: t + windowMs });
    if (++entry.count > max) throw new HttpError(429, 'too_many', 'Too many tries. Wait a minute and try again.');
  };
}
