import { createPublicKey, verify as verifySignature } from 'node:crypto';
import { HttpError } from '@/lib/http';

const KEYS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const SKEW = 60;
const REFETCH = 60_000;

const denied = () => new HttpError(401, 'sign_in', 'Sign in again to continue.');

export type AuthUser = { uid: string; email: string; phone_number: string; name: string };

export function createFirebaseVerifier({
  projectId,
  fetch: fetchImpl = globalThis.fetch,
  now = () => Date.now(),
}: {
  projectId: string;
  fetch?: typeof globalThis.fetch;
  now?: () => number;
}) {
  let keys = new Map<string, ReturnType<typeof createPublicKey>>();
  let freshUntil = 0;
  let fetchedAt = -Infinity;
  let loading: Promise<void> | undefined;

  async function load() {
    let res: Response;
    try {
      res = await fetchImpl(KEYS, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error('status ' + res.status);
      const body = (await res.json()) as { keys: import('crypto').JsonWebKey[] };
      keys = new Map(
        body.keys.map((k) => [
          String(k.kid),
          createPublicKey({ key: k, format: 'jwk' }),
        ]),
      );
    } catch (e) {
      if (keys.size && now() < freshUntil) return;
      throw new HttpError(503, 'sign_in_check', 'Sign-in can’t be checked right now. Try again in a minute.');
    }
    fetchedAt = now();
    freshUntil =
      fetchedAt +
      (Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1]) || 3600) * 1000;
  }
  const refresh = () => (loading ||= load().finally(() => { loading = undefined; }));

  async function keyFor(kid: string) {
    if (now() >= freshUntil) await refresh();
    if (!keys.has(kid) && now() - fetchedAt > REFETCH) await refresh();
    return keys.get(kid);
  }

  return async function verify(token: string): Promise<AuthUser> {
    const parts = String(token).split('.');
    let header: { alg?: string; kid?: string };
    let claims: Record<string, unknown>;
    try {
      header = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
      claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
    } catch {
      throw denied();
    }
    if (parts.length !== 3 || header?.alg !== 'RS256' || typeof header.kid !== 'string' || !claims) {
      throw denied();
    }
    const key = await keyFor(header.kid);
    if (
      !key ||
      !verifySignature(
        'RSA-SHA256',
        Buffer.from(parts[0] + '.' + parts[1]),
        key,
        Buffer.from(parts[2], 'base64url'),
      )
    ) {
      throw denied();
    }
    const t = now() / 1000;
    const sub = claims.sub;
    const good =
      claims.aud === projectId &&
      claims.iss === 'https://securetoken.google.com/' + projectId &&
      typeof sub === 'string' &&
      sub.trim() &&
      sub.length <= 128 &&
      (claims.exp as number) > t &&
      (claims.iat as number) <= t + SKEW &&
      (claims.auth_time as number) <= t + SKEW;
    if (!good) throw denied();
    return {
      uid: sub,
      email: claims.email_verified === true ? String(claims.email || '') : '',
      phone_number: String(claims.phone_number || claims.phone || ''),
      name: String(claims.name || ''),
    };
  };
}

export async function authenticate(request: Request, verify: (t: string) => Promise<AuthUser>) {
  const token = /^Bearer ([^\s]+)$/.exec(request.headers.get('authorization') || '')?.[1];
  if (!token) throw denied();
  const auth = await verify(token);
  if (!auth?.uid) throw denied();
  return auth;
}