'use client';

import { AdminPageHead, AdminTableSkeleton, istLabel } from '@/components/admin/AdminShell';
import { authApi } from '@/lib/auth-client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

type LatestOrder = {
  order_id: string;
  order_number?: string;
  date?: string;
  customer_name?: string;
  customer_phone?: string;
  total_amount?: number;
  order_status?: string;
  coupon_code?: string;
  creator_id?: string;
  channel?: string;
};

type DashboardPayload = {
  totals: {
    users: number;
    admins: number;
    creators: number;
    active_creators: number;
    orders: number;
    open_orders: number;
    coupons: number;
    active_coupons: number;
    revenue: number;
  };
  orders_by_status: Record<string, number>;
  latest_orders: LatestOrder[];
};

const STATUS_LABEL: Record<string, string> = {
  ENQUIRY_SENT: 'Enquiry sent',
  CONFIRMED: 'Confirmed',
  PAID: 'Paid',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export function AdminDashboard() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = (await authApi('/api/admin/dashboard')) as DashboardPayload;
      setData(payload);
    } catch (e) {
      setError((e as { message?: string }).message || 'Dashboard couldn’t load.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const totals = data?.totals;

  return (
    <>
      <AdminPageHead title="Overview">
        <Link className="btn btn-line" href="/admin/orders/">
          View orders
        </Link>
        <Link className="btn btn-gold" href="/admin/users/">
          Users & creators
        </Link>
      </AdminPageHead>

      {error ? (
        <p className="adm-banner" role="alert">
          {error}{' '}
          <button type="button" className="btn btn-line" onClick={() => void load()}>
            Try again
          </button>
        </p>
      ) : null}

      {loading ? (
        <div className="adm-stats" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="adm-stat">
              <span className="adm-skel adm-skel-stat" />
              <span className="adm-skel" />
            </div>
          ))}
        </div>
      ) : totals ? (
        <>
          <div className="adm-hero-stats">
            <article>
              <p className="hub-kicker">Revenue</p>
              <strong>₹{totals.revenue.toLocaleString('en-IN')}</strong>
              <span>Excluding cancelled orders</span>
            </article>
            <article>
              <p className="hub-kicker">Open orders</p>
              <strong>{totals.open_orders}</strong>
              <span>{totals.orders} orders in total</span>
            </article>
            <article>
              <p className="hub-kicker">Members</p>
              <strong>{totals.users}</strong>
              <span>
                {totals.admins} admin{totals.admins === 1 ? '' : 's'} · {totals.active_creators} active creators
              </span>
            </article>
          </div>
          <div className="adm-stats">
            <article className="adm-stat">
              <strong>{totals.orders}</strong>
              <span>Orders</span>
            </article>
            <article className="adm-stat">
              <strong>{totals.creators}</strong>
              <span>Creators · {totals.active_creators} active</span>
            </article>
            <article className="adm-stat">
              <strong>{totals.coupons}</strong>
              <span>Coupons · {totals.active_coupons} active</span>
            </article>
            <article className="adm-stat">
              <strong>{data?.orders_by_status.DELIVERED ?? 0}</strong>
              <span>Delivered</span>
            </article>
          </div>
        </>
      ) : null}

      {data?.orders_by_status ? (
        <div className="adm-status-row" aria-label="Orders by status">
          {Object.entries(STATUS_LABEL).map(([key, label]) => (
            <p key={key} className="adm-status-chip">
              <span>{label}</span>
              <strong>{data.orders_by_status[key] ?? 0}</strong>
            </p>
          ))}
        </div>
      ) : null}

      <div className="adm-section-head">
        <h2>Latest orders</h2>
        <Link href="/admin/orders/">See all</Link>
      </div>

      {loading ? (
        <AdminTableSkeleton
          columns={6}
          rows={5}
          labels={['Order', 'Date (IST)', 'Customer', 'Total', 'Status', '']}
        />
      ) : !data?.latest_orders.length ? (
        <p className="adm-empty">No orders yet.</p>
      ) : (
        <div className="adm-list">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Order</th>
                <th scope="col">Date (IST)</th>
                <th scope="col">Customer</th>
                <th scope="col">Total</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.latest_orders.map((o) => (
                <tr key={o.order_id}>
                  <td data-label="Order">
                    <strong>{o.order_id}</strong>
                    <span className="adm-sub">{o.order_number}</span>
                  </td>
                  <td data-label="Date (IST)">{istLabel(o.date)}</td>
                  <td data-label="Customer">
                    {o.customer_name || '—'}
                    <span className="adm-sub">{o.customer_phone}</span>
                  </td>
                  <td data-label="Total">₹{(o.total_amount ?? 0).toLocaleString('en-IN')}</td>
                  <td data-label="Status">
                    <span className="adm-badge">{o.order_status}</span>
                  </td>
                  <td className="adm-actions">
                    <Link className="btn btn-line" href="/admin/orders/">
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
