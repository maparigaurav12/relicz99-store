import { getServerApp } from '@/lib/server-app';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const url = new URL(request.url);
  url.pathname = '/api/reviews';
  const body = await request.arrayBuffer();
  const forwarded = new Request(url, {
    method: 'POST',
    headers: request.headers,
    body: body.byteLength ? body : undefined,
  });
  return getServerApp()(forwarded);
}