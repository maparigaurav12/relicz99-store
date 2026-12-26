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

// This shopper's orders and what's in them. Empty when there are none, or when EXEQRA has no orders collection yet.
export async function ordersOf(db, uid, auth) {
  // Orders are linked by customer_id where EXEQRA has that field, and otherwise by the shopper's verified email (or phone), which is how WhatsApp enquiry orders are stored today.
  const found = new Map();
  const take = list => { for (const o of list || []) found.set(o.id ?? o.data.order_id, o); };
  take(await db.list('orders', { firebase_uid: uid }));
  take(await db.list('orders', { customer_id: uid })); // older orders linked by customer_id
  if (auth?.email) take(await db.list('orders', { customer_email: auth.email }));
  if (auth?.phone_number) take(await db.list('orders', { customer_phone: auth.phone_number }));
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
    placed_at: text(o.data.placed_at) || o.createdAt,
    order_status: statusOf(o),
    total_amount: number(o.data.total_amount),
    currency: text(o.data.currency) || 'INR',
    items: o.items.map(i => { const p = byId.get(text(i.product_id)); return { product_name: text(i.product_name) || p?.product_name || 'Jersey', slug: p?.slug || '', size: text(i.size), quantity: number(i.quantity) || 1 }; })
  }));
  shown.sort((a, b) => (Date.parse(b.placed_at) || 0) - (Date.parse(a.placed_at) || 0));
  return { status: 200, body: { orders: shown } };
}
