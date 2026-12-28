import {
  fail,
  json,
  missingWriteTokens,
  ORDER_STATUSES,
  refField,
  requireAdmin,
  round,
  text,
} from '@/lib/admin-common';
import { HttpError } from '@/lib/http';
import type { ExeqraDb } from '@/lib/exeqra-records';
import type { AuthUser } from '@/lib/auth';

function orderDate(d: Record<string, unknown>) {
  return text(d.enquiry_sent_at) || text(d._createdAt) || text(d.createdAt);
}

function latestOrder(d: Record<string, unknown>) {
  return {
    order_id: text(d.order_id),
    order_number: text(d.order_number),
    date: orderDate(d),
    customer_name: text(d.customer_name),
    customer_phone: text(d.customer_phone),
    total_amount: Number(d.total_amount) || 0,
    order_status: text(d.order_status) || 'ENQUIRY_SENT',
    coupon_code: text(d.coupon_code),
    creator_id: refField(d.creator_id, 'creator_id'),
    channel: text(d.channel) || 'WHATSAPP_ENQUIRY',
  };
}

export async function adminDashboardResponse(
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

    const [users, orders, creators, coupons] = await Promise.all([
      db.listAll('users'),
      db.listAll('orders'),
      db.listAll('creators'),
      db.listAll('coupons'),
    ]);

    const userRows = users || [];
    const orderRows = (orders || []).map((r) => r.data);
    const creatorRows = creators || [];
    const couponRows = coupons || [];

    const ordersByStatus = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as Record<string, number>;
    let revenue = 0;
    let openOrders = 0;
    for (const d of orderRows) {
      const status = text(d.order_status) || 'ENQUIRY_SENT';
      ordersByStatus[status] = (ordersByStatus[status] || 0) + 1;
      if (status !== 'CANCELLED') revenue += Number(d.total_amount) || 0;
      if (status === 'ENQUIRY_SENT' || status === 'CONFIRMED' || status === 'PAID') openOrders += 1;
    }

    const latestOrders = [...orderRows]
      .sort((a, b) => Date.parse(orderDate(b) || '0') - Date.parse(orderDate(a) || '0'))
      .slice(0, 5)
      .map(latestOrder);

    return json({
      user,
      write_configured: missing.length === 0,
      missing_write_env: missing,
      totals: {
        users: userRows.length,
        admins: userRows.filter((r) => text(r.data.role).toLowerCase() === 'admin').length,
        creators: creatorRows.length,
        active_creators: creatorRows.filter((r) => r.data.is_active !== false).length,
        orders: orderRows.length,
        open_orders: openOrders,
        coupons: couponRows.length,
        active_coupons: couponRows.filter((r) => r.data.is_active !== false).length,
        revenue: round(revenue),
      },
      orders_by_status: ordersByStatus,
      latest_orders: latestOrders,
    });
  } catch (e) {
    if (e instanceof HttpError) return fail(e);
    log('Admin dashboard failed: ' + ((e as Error)?.name || 'error'));
    return json({ error: { code: 'unavailable', message: 'EXEQRA didn’t answer. Try again in a minute.' } }, 502);
  }
}
