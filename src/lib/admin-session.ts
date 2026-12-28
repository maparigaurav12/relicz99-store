import { fail, json, missingWriteTokens, requireAdmin } from '@/lib/admin-common';
import { HttpError } from '@/lib/http';
import type { ExeqraDb } from '@/lib/exeqra-records';
import type { AuthUser } from '@/lib/auth';

export async function adminSessionResponse(
  request: Request,
  {
    db,
    verify,
    env = process.env,
    log = console.error,
  }: {
    db: ExeqraDb;
    verify: (t: string) => Promise<AuthUser>;
    env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
    log?: (msg: string) => void;
  },
) {
  try {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
    if (request.method !== 'GET') return json({ error: { code: 'method', message: 'Not allowed.' } }, 405);
    const { user } = await requireAdmin(request, { db, verify });
    const missing = missingWriteTokens(env);
    return json({
      user,
      write_configured: missing.length === 0,
      missing_write_env: missing,
    });
  } catch (e) {
    if (e instanceof HttpError) return fail(e);
    log('Admin session failed: ' + ((e as Error)?.name || 'error'));
    return json({ error: { code: 'unavailable', message: 'EXEQRA didn’t answer. Try again in a minute.' } }, 502);
  }
}
