import { HttpError } from '@/lib/http';
import { refValue } from '@/lib/matchday-refs';

export { requireAdmin, roleOf } from '@/lib/admin-matchday';

export const round = (n: number) => Math.round(n * 100) / 100;

export const text = (v: unknown, max?: number) => {
  const s =
    typeof v === 'string'
      ? v.trim()
      : typeof v === 'number' && Number.isFinite(v)
        ? String(v)
        : '';
  return max ? s.slice(0, max) : s;
};

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export const fail = (e: HttpError) =>
  json(
    { error: { code: e.code, message: e.message, ...(e.fields && { fields: e.fields }) } },
    e.status,
  );

export const missingWriteTokens = (env: NodeJS.ProcessEnv | Record<string, string | undefined>) =>
  !text(env?.EXEQRA_INGEST_TOKEN) ? ['EXEQRA_INGEST_TOKEN'] : [];

export function assertWriteConfigured(env: NodeJS.ProcessEnv | Record<string, string | undefined>) {
  const missing = missingWriteTokens(env);
  if (missing.length) {
    throw new HttpError(
      503,
      'write_not_configured',
      'Admin writes aren’t configured yet. Add ' +
        missing.join(', ') +
        ' to the server environment (Vercel project settings).',
    );
  }
}

export function recordCreatedAt(r: { data?: Record<string, unknown> } | null | undefined) {
  const d = r?.data;
  return text(d?._createdAt) || text(d?.createdAt) || text(d?.enquiry_sent_at);
}

export function refField(v: unknown, field = 'id') {
  return refValue(v, field);
}

export const ORDER_STATUSES = [
  'ENQUIRY_SENT',
  'CONFIRMED',
  'PAID',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
] as const;

export const ORDER_CHANNELS = ['WHATSAPP_ENQUIRY', 'WEB_CHECKOUT', 'MANUAL'] as const;

export function istIsoLabel(iso?: string) {
  const t = Date.parse(iso || '');
  if (Number.isNaN(t)) return '—';
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(t)) + ' IST'
  );
}

