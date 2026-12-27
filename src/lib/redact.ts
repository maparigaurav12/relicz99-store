import type { AppSettings } from '@/lib/config';

export function safeDetail(message: string, settings: Partial<AppSettings> = {}) {
  let text = String(message || '').slice(0, 300);
  const secrets = [
    settings.exeqra?.ingestToken,
    settings.enquiry?.EXEQRA_ORDER_INGEST_TOKEN,
    process.env.EXEQRA_INGEST_TOKEN,
    process.env.EXEQRA_ORDER_INGEST_TOKEN,
    process.env.EXEQRA_ORDER_INGESTION_TOKEN,
  ].filter((v): v is string => typeof v === 'string' && v.length >= 6);
  for (const secret of secrets) text = text.split(secret).join('[redacted]');
  return text
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\b(?:col|wk|wka|ck|exq_wcw|exq)_[a-z0-9]{8,}\b/gi, '[redacted]');
}