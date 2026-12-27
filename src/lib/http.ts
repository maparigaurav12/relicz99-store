export class HttpError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string>;

  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const originAllowed = (origin: string, allowed: string[]) =>
  allowed.some((a) =>
    a.endsWith(':*')
      ? origin === a.slice(0, -2) ||
        (origin.startsWith(a.slice(0, -1)) && /^\d+$/.test(origin.slice(a.length - 1)))
      : origin === a,
  );

const MAX_BODY = 32 * 1024;

export async function readJSON(request: Request): Promise<Record<string, unknown>> {
  if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) {
    throw new HttpError(415, 'not_json', 'Send JSON.');
  }
  const chunks: Buffer[] = [];
  let size = 0;
  const body = request.body;
  if (body) {
    const reader = body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BODY) throw new HttpError(413, 'too_large', 'That’s too much text.');
      chunks.push(Buffer.from(value));
    }
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString() || '{}');
  } catch {
    throw new HttpError(400, 'bad_json', 'The request couldn’t be read.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new HttpError(400, 'bad_json', 'The request couldn’t be read.');
  }
  return parsed as Record<string, unknown>;
}

export function createLimiter(max: number, windowMs = 60_000, now = () => Date.now()) {
  const seen = new Map<string, { count: number; until: number }>();
  return (key: string) => {
    const t = now();
    if (seen.size > 10_000) {
      for (const [k, v] of seen) if (v.until <= t) seen.delete(k);
    }
    let entry = seen.get(key);
    if (!entry || entry.until <= t) seen.set(key, (entry = { count: 0, until: t + windowMs }));
    if (++entry.count > max) throw new HttpError(429, 'too_many', 'Too many tries. Wait a minute and try again.');
  };
}