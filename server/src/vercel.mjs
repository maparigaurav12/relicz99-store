// Runs the Relicz99 server (server/src/app.mjs) as Vercel Serverless Functions, so /api/me/* works on the deployment
// with the same Firebase ID token checks, origin rules and EXEQRA calls as the standalone server.
import { createApp } from './app.mjs';
import { createFirebaseVerifier } from './auth.mjs';
import { readConfig } from './config.mjs';
import { createExeqraAdmin } from './exeqraAdmin.mjs';

const first = (...names) => names.map(n => process.env[n]).find(v => typeof v === 'string' && v.trim())?.trim() || '';

// Settings from the Vercel environment. The Firebase project id may be named like the web config (NEXT_PUBLIC_…, VITE_…, PUBLIC_…).
// EXEQRA_BASE_URL defaults to EXEQRA's own address. ALLOWED_ORIGINS is optional: the deployment's own site is always allowed.
export function vercelSettings(env = process.env) {
  const projectId = first('FIREBASE_PROJECT_ID', 'NEXT_PUBLIC_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_PROJECT_ID', 'PUBLIC_FIREBASE_PROJECT_ID');
  const settings = readConfig({ ...env, FIREBASE_PROJECT_ID: projectId, EXEQRA_BASE_URL: env.EXEQRA_BASE_URL?.trim() || 'https://api.exeqra.com', ALLOWED_ORIGINS: env.ALLOWED_ORIGINS?.trim() || 'https://relicz99.com' });
  return settings;
}

let cached;
function app() {
  if (!cached) {
    const settings = vercelSettings();
    cached = createApp({ db: createExeqraAdmin(settings.exeqra), verify: createFirebaseVerifier(settings), settings: { ...settings, sameOrigin: true } });
  }
  return cached;
}

async function toRequest(req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : String(v));
  let body;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    if (req.body !== undefined && req.body !== null) body = typeof req.body === 'string' || Buffer.isBuffer(req.body) ? req.body : JSON.stringify(req.body);
    else { const chunks = []; for await (const c of req) chunks.push(c); body = Buffer.concat(chunks); }
    if (body.length === 0) body = undefined;
  }
  return new Request(proto + '://' + host + req.url, { method: req.method, headers, body });
}

const unavailable = () => Response.json({ error: { code: 'not_open', message: 'Accounts aren’t open on this deployment yet.' } }, { status: 503, headers: { 'cache-control': 'no-store' } });

// `path` is the route this function answers, used when Vercel passes the rewritten address instead of the original one.
export function vercelHandler(path) {
  return async function handler(req, res) {
    let request = req instanceof Request ? req : await toRequest(req);
    if (path && new URL(request.url).pathname !== path) { const url = new URL(request.url); url.pathname = path; request = new Request(url, request); }
    let answer;
    try { answer = await app()(request); } catch (e) { console.error('Relicz99 API settings: ' + e.message); answer = unavailable(); }
    if (req instanceof Request || !res) return answer;
    res.statusCode = answer.status;
    answer.headers.forEach((value, key) => res.setHeader(key, value));
    res.end(Buffer.from(await answer.arrayBuffer()));
  };
}
