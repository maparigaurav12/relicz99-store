const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const text = v => typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
const number = v => v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v);
export const statusOf = order => text(order.data.order_status).toUpperCase().replace(/[\s-]+/g, '_');

async function listIn(db, name, key, values) {
  const all = await Promise.all(chunks([...new Set(values)], 40).map(some => db.list(name, { [key]: some })));
  return all.flatMap(r => r || []);
}
function inline(value) { // items kept inside the order itself, as a list or as JSON text
  if (typeof value === 'string') { try { value = JSON.parse(value); } catch { return []; } }
  return Array.isArray(value) ? value.filter(i => i && typeof i === 'object') : [];
}
// The same mobile number written the ways it may be stored on an order: +91XXXXXXXXXX, 91XXXXXXXXXX, 0XXXXXXXXXX or XXXXXXXXXX.
function phoneForms(value) {
  const raw = text(value), digits = raw.replace(/\D/g, '');
  if (!digits) return [];
  const local = /^(?:91|0)?([6-9]\d{9})$/.exec(digits)?.[1];
  return local ? [raw, '+91' + local, '91' + local, '0' + local, local] : [raw, '+' + digits, digits];
}
// The mobile number saved on the shopper's own Users record, if any.
async function savedPhone(db, uid) {
  try { return text((await db.list('users', { firebase_uid: uid }))?.[0]?.data?.phone); } catch { return ''; }
}

// This shopper's orders and what's in them. Empty when there are none, or when EXEQRA has no orders collection yet.
// The Orders collection links an order to a shopper by firebase_uid, or (for WhatsApp enquiry orders) by customer_email / customer_phone.
// Only those three fields are queried: Orders has no customer_id, and EXEQRA answers 400 for a field it doesn't have.
export async function ordersOf(db, uid, auth) {
  const found = new Map();
  const take = list => { for (const o of list || []) found.set(text(o.data.order_id) || o.id, o); };
  take(await db.list('orders', { firebase_uid: uid }));
  if (auth?.email) take(await db.list('orders', { customer_email: auth.email }));
  const phones = [...new Set([...phoneForms(auth?.phone_number), ...phoneForms(await savedPhone(db, uid))])];
  if (phones.length) take(await db.list('orders', { customer_phone: phones }));
  const orders = [...found.values()];
  const lines = await listIn(db, 'orderItems', 'order_id', orders.map(o => text(o.data.order_id)).filter(Boolean));
  return orders.map(o => {
    const own = lines.filter(l => l.data.order_id === o.data.order_id).map(l => l.data);
    return { ...o, items: own.length ? own : inline(o.data.items) };
  });
}

export async function list({ db, auth }) {
  const orders = await ordersOf(db, auth.uid, auth);
  const products = await listIn(db, 'products', 'product_id', orders.flatMap(o => o.items.map(i => text(i.product_id))).filter(Boolean));
  const byId = new Map(products.map(p => [p.data.product_id, p.data]));
  const shown = orders.map(o => ({
    order_number: text(o.data.order_number) || text(o.data.order_id) || o.id,
    placed_at: text(o.data.placed_at) || text(o.data.enquiry_sent_at) || o.createdAt,
    order_status: statusOf(o),
    total_amount: number(o.data.total_amount),
    currency: text(o.data.currency) || 'INR',
    ...(text(o.data.coupon_code) && { coupon_code: text(o.data.coupon_code) }),
    ...(number(o.data.discount_amount) > 0 && { discount_amount: number(o.data.discount_amount) }),
    items: o.items.map(i => {
      const p = byId.get(text(i.product_id)), quantity = number(i.quantity) || 1, unit = number(i.unit_price);
      const line = number(i.line_total) ?? (unit === undefined ? undefined : unit * quantity);
      return { product_name: text(i.product_name) || p?.product_name || 'Jersey', slug: p?.slug || '', size: text(i.size), quantity, ...(unit !== undefined && { unit_price: unit }), ...(line !== undefined && { line_total: line }) };
    })
  }));
  shown.sort((a, b) => (Date.parse(b.placed_at) || 0) - (Date.parse(a.placed_at) || 0));
  return { status: 200, body: { orders: shown } };
}
