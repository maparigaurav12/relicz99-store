// Vercel Serverless Function: GET /api/auth-config.
// Hands the browser the public Firebase Web config from the deployment's environment variables, so sign-in can be switched on
// without committing those values. Only the four public client fields are ever returned; no token or secret is read or sent.
const pick = (env, name) => {
  for (const prefix of ['', 'NEXT_PUBLIC_', 'VITE_', 'PUBLIC_']) {
    const v = env[prefix + name];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
};

export function authConfig(env = process.env) {
  const apiKey = pick(env, 'FIREBASE_API_KEY'), projectId = pick(env, 'FIREBASE_PROJECT_ID'), appId = pick(env, 'FIREBASE_APP_ID');
  const authDomain = pick(env, 'FIREBASE_AUTH_DOMAIN') || (projectId ? projectId + '.firebaseapp.com' : '');
  if (!apiKey || !projectId || !appId) return { enabled: false, provider: 'firebase' };
  return { enabled: true, provider: 'firebase', apiBaseUrl: (env.AUTH_API_BASE_URL || '').trim().replace(/\/+$/, ''), firebase: { apiKey, authDomain, projectId, appId } };
}

export function answer(request, env = process.env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { allow: 'GET, HEAD, OPTIONS' } });
  if (request.method !== 'GET' && request.method !== 'HEAD') return Response.json({ error: { code: 'method', message: 'Not allowed.' } }, { status: 405, headers: { allow: 'GET, HEAD, OPTIONS', 'cache-control': 'no-store' } });
  const body = authConfig(env);
  return Response.json(request.method === 'HEAD' ? null : body, { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': body.enabled ? 'public, max-age=60' : 'no-store', 'x-content-type-options': 'nosniff' } });
}

export function GET(request) { return answer(request); }
export function HEAD(request) { return answer(request); }

// Node signature (req, res), which Vercel uses by default.
export default async function handler(req, res) {
  const request = req instanceof Request ? req : new Request('https://' + (req.headers?.host || 'localhost') + (req.url || '/api/auth-config'), { method: req.method || 'GET' });
  const response = answer(request);
  if (req instanceof Request || !res) return response;
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.end(Buffer.from(await response.arrayBuffer()));
}
