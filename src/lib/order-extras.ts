/**
 * Tracking and cancellation details for an order.
 * The Orders collection has no dedicated fields for these, so they are kept as
 * marked lines inside `notes`. Dedicated fields are read too when a record has them.
 */

export type OrderTracking = {
  courier?: string;
  number?: string;
  url?: string;
  eta?: string;
};

export type OrderCancellation = { note: string; at?: string };

const TRACKING_LINES: [keyof OrderTracking, string][] = [
  ['courier', 'Tracking courier'],
  ['number', 'Tracking number'],
  ['url', 'Tracking link'],
  ['eta', 'Tracking ETA'],
];

const TRACKING_RE = /^\[(Tracking courier|Tracking number|Tracking link|Tracking ETA)\]\s*(.*)$/i;
const CANCEL_RE = /^\[Cancelled by customer(?: (\S+))?\]\s*(.*)$/i;

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');

export const oneLine = (v: unknown, max = 200) =>
  str(v)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

export function safeLink(v: unknown) {
  const raw = str(v);
  if (!raw) return '';
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
  } catch {
    return '';
  }
}

const lines = (notes: unknown) => (str(notes) ? str(notes).split(/\r?\n/) : []);

export function withoutTrackingLines(notes: unknown) {
  return lines(notes)
    .filter((l) => !TRACKING_RE.test(l.trim()))
    .join('\n')
    .trim();
}

export function withoutReservedLines(notes: unknown) {
  return lines(notes)
    .filter((l) => !TRACKING_RE.test(l.trim()) && !CANCEL_RE.test(l.trim()))
    .join('\n')
    .trim();
}

export function cleanTracking(t: OrderTracking): OrderTracking {
  const out: OrderTracking = {};
  const courier = oneLine(t.courier, 80);
  const number = oneLine(t.number, 80);
  const url = safeLink(t.url);
  const eta = oneLine(t.eta, 40);
  if (courier) out.courier = courier;
  if (number) out.number = number;
  if (url) out.url = url;
  if (eta) out.eta = eta;
  return out;
}

export const TRACKING_FIELDS: Record<keyof OrderTracking, string[]> = {
  courier: ['courier', 'courier_name', 'carrier', 'shipping_carrier', 'tracking_courier'],
  number: ['tracking_number', 'tracking_id', 'awb', 'awb_number'],
  url: ['tracking_url', 'tracking_link'],
  eta: ['estimated_delivery', 'estimated_delivery_at', 'expected_delivery', 'delivery_eta'],
};

export function trackingOf(d: Record<string, unknown>): OrderTracking {
  const found: OrderTracking = {};
  for (const l of lines(d.notes)) {
    const m = TRACKING_RE.exec(l.trim());
    if (!m) continue;
    const key = TRACKING_LINES.find(([, label]) => label.toLowerCase() === m[1].toLowerCase())?.[0];
    if (key) found[key] = m[2];
  }
  for (const [key, fields] of Object.entries(TRACKING_FIELDS) as [keyof OrderTracking, string[]][]) {
    const value = fields.map((f) => str(d[f])).find(Boolean);
    if (value) found[key] = value;
  }
  return cleanTracking(found);
}

export function withTrackingLines(notes: unknown, t: OrderTracking) {
  const clean = cleanTracking(t);
  const marked = TRACKING_LINES.filter(([k]) => clean[k]).map(([k, label]) => '[' + label + '] ' + clean[k]);
  return [withoutTrackingLines(notes), ...marked].filter(Boolean).join('\n');
}

export function cancellationOf(d: Record<string, unknown>): OrderCancellation | null {
  const dedicated = oneLine(d.cancellation_note || d.cancellation_reason, 500);
  if (dedicated) {
    const at = str(d.cancelled_at);
    return { note: dedicated, ...(at && { at }) };
  }
  let found: OrderCancellation | null = null;
  for (const l of lines(d.notes)) {
    const m = CANCEL_RE.exec(l.trim());
    if (m && m[2].trim()) found = { note: m[2].trim(), ...(m[1] && { at: m[1] }) };
  }
  return found;
}

export function withCancellationLine(notes: unknown, note: string, at: string) {
  const kept = lines(notes)
    .filter((l) => !CANCEL_RE.test(l.trim()))
    .join('\n')
    .trim();
  return [kept, '[Cancelled by customer ' + at + '] ' + oneLine(note, 500)].filter(Boolean).join('\n');
}
