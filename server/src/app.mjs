// The whole server as one function from Request to Response, so it runs on Node, or behind any host that uses the same standard.
import { authenticate } from './auth.mjs';
import { ExeqraError } from './exeqraAdmin.mjs';
import { HttpError, createLimiter, originAllowed } from './http.mjs';
import * as orders from './routes/orders.mjs';
import * as profile from './routes/profile.mjs';
import * as reviews from './routes/reviews.mjs';
import { recordEnquiry } from './routes/enquiries.mjs';

const ROUTES = {
  '/api/health': { GET: { open: true, run: () => ({ status: 200, body: { ok: true } }) } },
  '/api/me/sync': { POST: { run: profile.sync } },
  '/api/me/profile': { GET: { run: profile.read }, PATCH: { run: profile.edit } },
  '/api/me/orders': { GET: { run: orders.list } },
  '/api/reviews': { POST: { run: reviews.submit, slow: true } },
  // Shoppers order on WhatsApp without signing in, so this one needs no Firebase token. It answers with its own Response.
  '/api/whatsapp-enquiry': { POST: { open: true, enquiry: true } }
};

export function createApp({ db, verify, settings, log = console.error }) {
  const limit = createLimiter(60), limitWrites = createLimiter(6);

  async function answer(request) {
    const route = ROUTES[new URL(request.url).pathname];
    if (!route) throw new HttpError(404, 'not_found', 'Not found.');
    const action = route[request.method];
    if (!action) throw new HttpError(405, 'method', 'Not allowed.');
    if (action.enquiry) return recordEnquiry(request, { env: settings.enquiry || process.env });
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
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS', 'access-control-allow-headers': 'Authorization, Content-Type', 'access-control-max-age': '600' } });
    try {
      const result = await answer(request);
      if (result instanceof Response) { for (const [k, v] of Object.entries(headers)) if (!result.headers.has(k)) result.headers.set(k, v); return result; }
      return Response.json(result.body, { status: result.status, headers });
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: { code: e.code, message: e.message, ...(e.fields && { fields: e.fields }) } }, { status: e.status, headers });
      log(e instanceof ExeqraError ? e.message : e); // details stay in the server log
      return Response.json({ error: { code: 'unavailable', message: 'Our store server isn’t answering. Try again in a minute.' } }, { status: e instanceof ExeqraError ? 502 : 500, headers });
    }
  };
}
