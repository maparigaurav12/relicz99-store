// Client-safe IST helpers for admin forms (no server-only imports).
const IST = 'Asia/Kolkata';

const text = (v: unknown) =>
  typeof v === 'string'
    ? v.trim()
    : typeof v === 'number' && Number.isFinite(v)
      ? String(v)
      : '';

/** `datetime-local` value interpreted as IST (not the browser’s local zone). */
export function isoToIstDatetimeLocal(iso?: string): string {
  const s = text(iso);
  if (!s) return '';
  const t = Date.parse(s);
  if (Number.isNaN(t)) return '';
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: IST,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .formatToParts(new Date(t))
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function istDatetimeLocalToIso(local?: string): string {
  const s = text(local);
  if (!s) return '';
  if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) {
    const t = Date.parse(s);
    return Number.isNaN(t) ? s : new Date(t).toISOString();
  }
  const withZone = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)
    ? s + ':00+05:30'
    : /^\d{4}-\d{2}-\d{2}$/.test(s)
      ? s + 'T00:00:00+05:30'
      : s.includes('T')
        ? s + '+05:30'
        : s;
  const t = Date.parse(withZone);
  return Number.isNaN(t) ? s : new Date(t).toISOString();
}