import type { AuthUser } from '@/lib/auth';
import type { ExeqraDb, ExeqraRecord } from '@/lib/exeqra-records';

const chunks = <T>(a: T[], n: number) =>
  Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const text = (v: unknown) =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
const number = (v: unknown) =>
  v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v);

export const statusOf = (order: ExeqraRecord) =>
  text(order.data.order_status).toUpperCase().replace(/[\s-]+/g, '_');

async function listIn(
  db: ExeqraDb,
  name: 'orderItems' | 'products',
  key: string,
  values: string[],
) {
  const all = await Promise.all(
    chunks([...new Set(values)], 40).map((some) => db.list(name, { [key]: some })),
  );
  return all.flatMap((r) => r || []);
}

function inline(value: unknown) {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value.filter((i) => i && typeof i === 'object') : [];
}

function phoneForms(value: unknown) {
  const raw = text(value);
  const digits = raw.replace(/\D/g, '');
  if (!digits) return [];
  const local = /^(?:91|0)?([6-9]\d{9})$/.exec(digits)?.[1];
  return local ? [raw, '+91' + local, '91' + local, '0' + local, local] : [raw, '+' + digits, digits];
}

async function savedPhone(db: ExeqraDb, uid: string) {
  try {
    return text((await db.list('users', { firebase_uid: uid }))?.[0]?.data?.phone);
  } catch {
    return '';
  }
}

export type OrderWithItems = ExeqraRecord & { items: Record<string, unknown>[] };

export async function ordersOf(db: ExeqraDb, uid: string, auth: AuthUser): Promise<OrderWithItems[]> {
  const found = new Map<string, ExeqraRecord>();
  const take = (list: ExeqraRecord[] | null) => {
    for (const o of list || []) found.set(text(o.data.order_id) || o.id, o);
  };
  take(await db.list('orders', { firebase_uid: uid }));
  if (auth?.email) take(await db.list('orders', { customer_email: auth.email }));
  const phones = [
    ...new Set([...phoneForms(auth?.phone_number), ...phoneForms(await savedPhone(db, uid))]),
  ];
  if (phones.length) take(await db.list('orders', { customer_phone: phones }));
  const orders = [...found.values()];
  const lines = await listIn(
    db,
    'orderItems',
    'order_id',
    orders.map((o) => text(o.data.order_id)).filter(Boolean),
  );
  return orders.map((o) => {
    const own = lines
      .filter((l) => l.data.order_id === o.data.order_id)
      .map((l) => l.data);
    return { ...o, items: own.length ? own : inline(o.data.items) };
  });
}

export async function list({ db, auth }: { db: ExeqraDb; auth: AuthUser }) {
  const orders = await ordersOf(db, auth.uid, auth);
  const products = await listIn(
    db,
    'products',
    'product_id',
    orders.flatMap((o) => o.items.map((i) => text(i.product_id))).filter(Boolean),
  );
  const byId = new Map(products.map((p) => [p.data.product_id, p.data]));
  const shown = orders.map((o) => ({
    order_number: text(o.data.order_number) || text(o.data.order_id) || o.id,
    placed_at: text(o.data.placed_at) || text(o.data.enquiry_sent_at) || '',
    order_status: statusOf(o),
    total_amount: number(o.data.total_amount),
    currency: text(o.data.currency) || 'INR',
    ...(text(o.data.coupon_code) && { coupon_code: text(o.data.coupon_code) }),
    ...((number(o.data.discount_amount) ?? 0) > 0 && {
      discount_amount: number(o.data.discount_amount),
    }),
    items: o.items.map((i) => {
      const p = byId.get(text(i.product_id));
      const quantity = number(i.quantity) || 1;
      const unit = number(i.unit_price);
      const line = number(i.line_total) ?? (unit === undefined ? undefined : unit * quantity);
      return {
        product_name: text(i.product_name) || String(p?.product_name || 'Jersey'),
        slug: String(p?.slug || ''),
        size: text(i.size),
        quantity,
        ...(unit !== undefined && { unit_price: unit }),
        ...(line !== undefined && { line_total: line }),
      };
    }),
  }));
  shown.sort((a, b) => (Date.parse(b.placed_at) || 0) - (Date.parse(a.placed_at) || 0));
  return { status: 200, body: { orders: shown } };
}