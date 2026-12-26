// Checks Firebase ID tokens with Google's public keys. No Firebase service account is needed.
import { createPublicKey, verify as verifySignature } from 'node:crypto';
import { HttpError } from './http.mjs';

const KEYS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const SKEW = 60, REFETCH = 60_000;
const denied = () => new HttpError(401, 'sign_in', 'Sign in again to continue.');

export function createFirebaseVerifier({ projectId, fetch = globalThis.fetch, now = Date.now }) {
  let keys = new Map(), freshUntil = 0, fetchedAt = -Infinity, loading;

  async function load() {
    let res, body;
    try {
      res = await fetch(KEYS, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error('status ' + res.status);
      body = await res.json();
      keys = new Map(body.keys.map(k => [k.kid, createPublicKey({ key: k, format: 'jwk' })]));
    } catch (e) {
      if (keys.size && now() < freshUntil) return; // the keys we have are still good
      throw new HttpError(503, 'sign_in_check', 'Sign-in can’t be checked right now. Try again in a minute.', undefined, e);
    }
    fetchedAt = now();
    freshUntil = fetchedAt + (Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1]) || 3600) * 1000;
  }
  const refresh = () => loading ||= load().finally(() => { loading = undefined; });

  async function keyFor(kid) {
    if (now() >= freshUntil) await refresh();
    if (!keys.has(kid) && now() - fetchedAt > REFETCH) await refresh(); // Google may have added a key; made-up ids can't cause a request each time
    return keys.get(kid);
  }

  return async function verify(token) {
    const parts = String(token).split('.');
    let header, claims;
    try { [header, claims] = parts.slice(0, 2).map(p => JSON.parse(Buffer.from(p, 'base64url'))); } catch { throw denied(); }
    if (parts.length !== 3 || header?.alg !== 'RS256' || typeof header.kid !== 'string' || !claims) throw denied();
    const key = await keyFor(header.kid);
    if (!key || !verifySignature('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), key, Buffer.from(parts[2], 'base64url'))) throw denied();
    const t = now() / 1000;
    const good = claims.aud === projectId && claims.iss === 'https://securetoken.google.com/' + projectId
      && typeof claims.sub === 'string' && claims.sub.trim() && claims.sub.length <= 128
      && claims.exp > t && claims.iat <= t + SKEW && claims.auth_time <= t + SKEW;
    if (!good) throw denied();
    return { uid: claims.sub, email: claims.email_verified === true ? claims.email || '' : '', phone_number: claims.phone_number || '', name: claims.name || '' };
  };
}

// Reads the Authorization header. `verify` can be swapped in tests.
export async function authenticate(request, verify) {
  const token = /^Bearer ([^\s]+)$/.exec(request.headers.get('authorization') || '')?.[1];
  if (!token) throw denied();
  const auth = await verify(token);
  if (!auth?.uid) throw denied();
  return auth;
}
