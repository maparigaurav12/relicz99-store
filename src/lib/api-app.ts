import { authenticate, type AuthUser } from '@/lib/auth';
import { authConfig } from '@/lib/auth-config';
import type { AppSettings } from '@/lib/config';
import { ExeqraError, type ExeqraDb } from '@/lib/exeqra-records';
import { HttpError, createLimiter, originAllowed } from '@/lib/http';
import { safeDetail } from '@/lib/redact';
import * as orders from '@/lib/orders';
import * as profile from '@/lib/profile';
import * as reviews from '@/lib/reviews';
import { recordEnquiry } from '@/lib/enquiries';
import { matchdayResponse } from '@/lib/matchday';
import { adminMatchdayResponse } from '@/lib/admin-matchday';

type JsonResult = { status: number; body: unknown };

type RouteHandler = (ctx: {
  db: ExeqraDb;
  auth: AuthUser;
  request: Request;
  settings: AppSettings;
}) => Promise<JsonResult>;

type RouteAction = {
  open?: boolean;
  matchday?: boolean;
  admin?: boolean;
  enquiry?: boolean;
  slow?: boolean;
  run?: RouteHandler | ((ctx: { request: Request }) => JsonResult | Promise<JsonResult>);
};

const ROUTES: Record<string, Record<string, RouteAction>> = {
  '/api/health': { GET: { open: true, run: () => ({ status: 200, body: { ok: true } }) } },
  '/api/auth-config': {
    GET: {
      open: true,
      run: () => ({ status: 200, body: authConfig() }),
    },
  },
  '/api/me/sync': { POST: { run: profile.sync } },
  '/api/me/profile': { GET: { run: profile.read }, PATCH: { run: profile.edit } },
  '/api/me': { GET: { run: profile.read } },
  '/api/me/orders': { GET: { run: orders.list } },
  '/api/reviews': { POST: { run: reviews.submit, slow: true } },
  '/api/whatsapp-enquiry': { POST: { open: true, enquiry: true } },
  '/api/matchday': {
    GET: { open: true, matchday: true },
    OPTIONS: { open: true, matchday: true },
  },
  '/api/admin/matchday': {
    GET: { open: true, admin: true },
    POST: { open: true, admin: true },
    PUT: { open: true, admin: true },
    PATCH: { open: true, admin: true },
    OPTIONS: { open: true, admin: true },
  },
};

export function createApp({
  db,
  verify,
  settings,
  log = console.error,
}: {
  db: ExeqraDb;
  verify: (t: string) => Promise<AuthUser>;
  settings: AppSettings;
  log?: (msg: unknown) => void;
}) {
  const limit = createLimiter(60);
  const limitWrites = createLimiter(6);

  async function answer(request: Request): Promise<JsonResult | Response> {
    const pathname = new URL(request.url).pathname.replace(/\/+$/, '') || '/';
    const route = ROUTES[pathname];
    if (!route) throw new HttpError(404, 'not_found', 'Not found.');
    const action = route[request.method];
    if (!action) throw new HttpError(405, 'method', 'Not allowed.');
    if (action.matchday) return matchdayResponse(request);
    if (action.admin) return adminMatchdayResponse(request, { db, verify });
    if (action.enquiry) {
      return recordEnquiry(request, {
        env: {
          ...(settings.enquiry || process.env),
          FIREBASE_PROJECT_ID: settings.projectId,
          EXEQRA_INGEST_TOKEN: settings.exeqra.ingestToken,
        },
        db,
      });
    }
    if (action.open && action.run) {
      const openRun = action.run as (ctx: { request: Request }) => JsonResult | Promise<JsonResult>;
      return openRun({ request });
    }
    const auth = await authenticate(request, verify);
    limit(auth.uid);
    if (action.slow) limitWrites(auth.uid);
    if (!action.run) throw new HttpError(405, 'method', 'Not allowed.');
    return (action.run as RouteHandler)({ db, auth, request, settings });
  }

  return async function handle(request: Request): Promise<Response> {
    const origin = request.headers.get('origin');
    const own =
      settings.sameOrigin &&
      origin &&
      URL.canParse(origin) &&
      new URL(origin).host.replace(/^www\./, '') ===
        (request.headers.get('x-forwarded-host') || request.headers.get('host') || new URL(request.url).host)
          .split(',')[0]
          .trim()
          .replace(/^www\./, '');
    const allowed = origin && (own || originAllowed(origin, settings.allowedOrigins));
    const headers: Record<string, string> = {
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      vary: 'Origin',
      ...(allowed && origin ? { 'access-control-allow-origin': origin } : {}),
    };
    if (origin && !allowed) {
      return Response.json(
        { error: { code: 'origin', message: 'This site can’t use this server.' } },
        { status: 403, headers },
      );
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          ...headers,
          'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS',
          'access-control-allow-headers': 'Authorization, Content-Type',
          'access-control-max-age': '600',
        },
      });
    }
    try {
      const result = await answer(request);
      if (result instanceof Response) {
        for (const [k, v] of Object.entries(headers)) {
          if (!result.headers.has(k)) result.headers.set(k, v);
        }
        return result;
      }
      return Response.json(result.body, { status: result.status, headers });
    } catch (e) {
      if (e instanceof HttpError) {
        return Response.json(
          {
            error: {
              code: e.code,
              message: e.message,
              ...(e.fields && { fields: e.fields }),
            },
          },
          { status: e.status, headers },
        );
      }
      log(e instanceof ExeqraError ? e.message : e);
      const detail = e instanceof ExeqraError ? safeDetail(e.message, settings) : undefined;
      return Response.json(
        {
          error: {
            code: 'unavailable',
            message: 'Our store server isn’t answering. Try again in a minute.',
            ...(detail && { detail }),
          },
        },
        { status: e instanceof ExeqraError ? 502 : 500, headers },
      );
    }
  };
}