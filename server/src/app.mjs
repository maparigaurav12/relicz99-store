// The whole server as one function from Request to Response, so it runs on Node, or behind any host that uses the same standard.
import { authenticate } from './auth.mjs';
import { ExeqraError } from './exeqraAdmin.mjs';
import { HttpError, createLimiter, originAllowed } from './http.mjs';
import * as orders from './routes/orders.mjs';
import * as profile from './routes/profile.mjs';
import * as reviews from './routes/reviews.mjs';
import { recordEnquiry } from './routes/enquiries.mjs';
import { matchdayResponse } from './matchday.mjs';
import { adminMatchdayResponse } from './routes/admin.mjs';

const ROUTES = {
  '/api/health': { GET: { open: true, run: () => ({ status: 200, body: { ok: true } }) } },
  '/api/me/sync': { POST: { run: profile.sync } },
  '/api/me/profile': { GET: { run: profile.read }, PATCH: { run: profile.edit } },
  // Same profile answer as GET /api/me/profile, including role.
  '/api/me': { GET: { run: profile.read } },
  '/api/me/orders': { GET: { run: orders.list } },
  '/api/reviews': { POST: { run: reviews.submit, slow: true } },
  // Shoppers order on WhatsApp without signing in, so this one needs no Firebase token. It answers with its own Response.
  '/api/whatsapp-enquiry': { POST: { open: true, enquiry: true } },
  // Matchday Specials campaigns, public. Answers with its own Response.
  '/api/matchday': { GET: { open: true, matchday: true }, OPTIONS: { open: true, matchday: true } },
  // /admin Matchday Campaigns. Checks the Firebase token and Users.role itself. Answers with its own Response.
  '/api/admin/matchday': { GET: { open: true, admin: true }, POST: { open: true, admin: true }, PUT: { open: true, admin: true }, PATCH: { open: true, admin: true }, OPTIONS: { open: true, admin: true } }
};

// Keeps any configured secret, and anything that looks like a token, out of the detail shown to the browser.
function safeDetail(message, settings = {}) {
  let text = String(message || '').slice(0, 300);
  const secrets = [settings.exeqra?.token, settings.exeqra?.usersIngestToken, settings.enquiry?.EXEQRA_ORDER_INGEST_TOKEN, settings.enquiry?.EXEQRA_ORDER_INGESTION_TOKEN, ...['EXEQRA_COUPONS_INGEST_TOKEN', 'EXEQRA_MATCHDAY_CAMPAIGNS_INGEST_TOKEN', 'EXEQRA_MATCHDAY_PRODUCTS_INGEST_TOKEN'].map(k => process.env[k])].filter(v => typeof v === 'string' && v.length >= 6);
  for (const secret of secrets) text = text.split(secret).join('[redacted]');
  return text.replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').replace(/\b(?:col|wk|wka|ck)_[a-z0-9]{8,}\b/gi, '[redacted]');
}

export function createApp({ db, verify, settings, log = console.error }) {
  const limit = createLimiter(60), limitWrites = createLimiter(6);

  async function answer(request) {
    const route = ROUTES[new URL(request.url).pathname];
    if (!route) throw new HttpError(404, 'not_found', 'Not found.');
    const action = route[request.method];
    if (!action) throw new HttpError(405, 'method', 'Not allowed.');
    if (action.matchday) return matchdayResponse(request);
    if (action.admin) return adminMatchdayResponse(request, { db, verify, settings });
    if (action.enquiry) return recordEnquiry(request, { env: { ...(settings.enquiry || process.env), FIREBASE_PROJECT_ID: settings.projectId } });
    if (action.open) return action.run({ request });
    const auth = await authenticate(request, verify);
    limit(auth.uid);
    if (action.slow) limitWrites(auth.uid);
    return action.run({ db, auth, request, settings });
  }

  return async function handle(request) {
    const origin = request.headers.get('origin');
    // On Vercel the functions share the site's own address, so a request from the same host is always allowed.
    const own = settings.sameOrigin && origin && URL.canParse(origin) && new URL(origin).host.replace(/^www\./, '') === (request.headers.get('x-forwarded-host') || request.headers.get('host') || new URL(request.url).host).split(',')[0].trim().replace(/^www\./, '');
    const allowed = origin && (own || originAllowed(origin, settings.allowedOrigins));
    const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'Origin', ...(allowed && { 'access-control-allow-origin': origin }) };
    if (origin && !allowed) return Response.json({ error: { code: 'origin', message: 'This site can’t use this server.' } }, { status: 403, headers });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS', 'access-control-allow-headers': 'Authorization, Content-Type', 'access-control-max-age': '600' } });
    try {
      const result = await answer(request);
      if (result instanceof Response) { for (const [k, v] of Object.entries(headers)) if (!result.headers.has(k)) result.headers.set(k, v); return result; }
      return Response.json(result.body, { status: result.status, headers });
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: { code: e.code, message: e.message, ...(e.fields && { fields: e.fields }) } }, { status: e.status, headers });
      log(e instanceof ExeqraError ? e.message : e); // details stay in the server log
      // The shopper sees the same message; `detail` names the EXEQRA step and status so a failure can be diagnosed from the Network tab. Tokens are never part of it.
      const detail = e instanceof ExeqraError ? safeDetail(e.message, settings) : undefined;
      return Response.json({ error: { code: 'unavailable', message: 'Our store server isn’t answering. Try again in a minute.', ...(detail && { detail }) } }, { status: e instanceof ExeqraError ? 502 : 500, headers });
    }
  };
}
