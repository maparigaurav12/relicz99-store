import type { OrderCancellation, OrderTracking } from '@/lib/order-extras';

export type MyOrderItem = {
  slug?: string;
  product_name?: string;
  size?: string;
  color?: string;
  quantity?: number;
  unit_price?: number;
  line_total?: number;
  image?: string;
};

export type MyOrder = {
  order_number: string;
  order_status?: string;
  placed_at?: string;
  total_amount?: number;
  subtotal?: number;
  shipping_amount?: number;
  coupon_code?: string;
  discount_amount?: number;
  item_count?: number;
  channel?: string;
  delivery?: { name?: string; phone?: string; email?: string; line?: string; city?: string; pincode?: string };
  tracking?: OrderTracking;
  cancellation?: OrderCancellation;
  can_cancel?: boolean;
  items?: MyOrderItem[];
};

export const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Awaiting confirmation' },
  { id: 'processing', label: 'Processing' },
  { id: 'shipped', label: 'Shipped' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'cancelled', label: 'Cancelled' },
] as const;

export type StatusFilter = (typeof STATUS_FILTERS)[number]['id'];
export type OrderSort = 'newest' | 'oldest' | 'high' | 'low';

export type OrderFilters = { query: string; status: StatusFilter; period: string; sort: OrderSort };

export const NO_FILTERS: OrderFilters = { query: '', status: 'all', period: 'any', sort: 'newest' };

export function statusGroup(status = ''): Exclude<StatusFilter, 'all'> {
  if (/CANCEL|RETURN|REFUND|FAIL/.test(status)) return 'cancelled';
  if (status === 'DELIVERED') return 'delivered';
  if (/SHIP|DISPATCH|TRANSIT|OUT_FOR/.test(status)) return 'shipped';
  if (!status || /ENQUIRY|PENDING/.test(status)) return 'pending';
  return 'processing';
}

const LABELS: Record<string, string> = {
  ENQUIRY_SENT: 'Awaiting confirmation',
  CONFIRMED: 'Confirmed',
  PAID: 'Paid',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export function statusLabel(status = '') {
  if (!status) return 'Received';
  return LABELS[status] || status.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

export const STEPS = ['Placed', 'Confirmed', 'Paid', 'Shipped', 'Delivered'];

export function stepIndex(status = '') {
  if (status === 'PAID') return 2;
  return { pending: 0, processing: 1, shipped: 3, delivered: 4, cancelled: -1 }[statusGroup(status)];
}

export function itemCount(o: MyOrder) {
  const items = o.items || [];
  return items.length ? items.reduce((n, i) => n + (Number(i.quantity) || 1), 0) : Number(o.item_count) || 0;
}

export const itemCountLabel = (n: number) => n + (n === 1 ? ' item' : ' items');

const DAY = 86_400_000;
const placed = (o: MyOrder) => Date.parse(o.placed_at || '') || 0;

export function periodOptions(orders: MyOrder[], now = Date.now()) {
  const thisYear = new Date(now).getFullYear();
  const years = [...new Set(orders.map(placed).filter(Boolean).map((t) => new Date(t).getFullYear()))]
    .filter((y) => y < thisYear)
    .sort((a, b) => b - a);
  return [
    { id: 'any', label: 'Any time' },
    { id: '30', label: 'Last 30 days' },
    { id: '90', label: 'Last 3 months' },
    { id: '180', label: 'Last 6 months' },
    { id: 'y' + thisYear, label: 'This year' },
    ...years.map((y) => ({ id: 'y' + y, label: String(y) })),
  ];
}

function inPeriod(o: MyOrder, period: string, now: number) {
  if (period === 'any') return true;
  const t = placed(o);
  if (!t) return false;
  if (period.startsWith('y')) return new Date(t).getFullYear() === Number(period.slice(1));
  return t >= now - Number(period) * DAY;
}

function matchesQuery(o: MyOrder, q: string) {
  if (!q) return true;
  const hay = [
    o.order_number,
    o.coupon_code,
    statusLabel(o.order_status),
    o.tracking?.number,
    o.tracking?.courier,
    ...(o.items || []).map((i) => i.product_name),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => hay.includes(word));
}

export function filterOrders(orders: MyOrder[], f: OrderFilters, now = Date.now()) {
  const q = f.query.trim();
  const out = orders.filter(
    (o) =>
      (f.status === 'all' || statusGroup(o.order_status) === f.status) && inPeriod(o, f.period, now) && matchesQuery(o, q),
  );
  const total = (o: MyOrder) => Number(o.total_amount) || 0;
  const by: Record<OrderSort, (a: MyOrder, b: MyOrder) => number> = {
    newest: (a, b) => placed(b) - placed(a),
    oldest: (a, b) => placed(a) - placed(b),
    high: (a, b) => total(b) - total(a),
    low: (a, b) => total(a) - total(b),
  };
  return out.sort(by[f.sort]);
}
