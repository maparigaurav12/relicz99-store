import { getServerApp } from '@/lib/server-app';

export const dynamic = 'force-dynamic';

type RouteCtx = { params: Promise<{ path?: string[] }> };

function apiRequest(request: Request, segments: string[] | undefined): Request {
  const url = new URL(request.url);
  const pathname = ('/api/' + (segments?.length ? segments.join('/') : '')).replace(/\/+$/, '');
  if (pathname.replace(/\/+$/, '') === url.pathname.replace(/\/+$/, '')) return request;
  return new Request(url.origin + pathname + url.search, request);
}

async function handle(request: Request, ctx: RouteCtx) {
  const { path } = await ctx.params;
  try {
    return await getServerApp()(apiRequest(request, path));
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Missing settings';
    console.error('Relicz99 API settings: ' + message);
    return Response.json(
      { error: { code: 'not_open', message: 'Accounts aren’t open on this deployment yet.' } },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    );
  }
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
export const OPTIONS = handle;