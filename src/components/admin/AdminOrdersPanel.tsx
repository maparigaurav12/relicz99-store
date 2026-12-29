'use client';

import { AdminFormModal, AdminWaitModal } from '@/components/admin/AdminFormSection';
import { AdminSearchSelect } from '@/components/admin/AdminSearchSelect';
import { AdminPageHead, AdminTableSkeleton, istLabel } from '@/components/admin/AdminShell';
import { authApi } from '@/lib/auth-client';
import { useCallback, useEffect, useState } from 'react';

type OrderRow = {
  order_id: string;
  order_number?: string;
  date?: string;
  customer_name?: string;
  customer_phone?: string;
  customer_email?: string;
  shipping_address?: string;
  city?: string;
  pincode?: string;
  firebase_uid?: string;
  item_count?: number;
  subtotal?: number;
  discount_amount?: number;
  shipping_amount?: number;
  total_amount?: number;
  order_status?: string;
  coupon_id?: string;
  coupon_code?: string;
  creator_id?: string;
  channel?: string;
  notes?: string;
  tracking_courier?: string;
  tracking_number?: string;
  tracking_url?: string;
  tracking_eta?: string;
};

type LineItem = {
  product_id: string;
  variant_id?: string;
  product_name?: string;
  size?: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  order_item_id?: string;
  excluded?: boolean;
};

type CatalogCoupon = {
  coupon_id: string;
  code: string;
  coupon_type: string;
  discount_type?: string;
  discount_value?: number;
  is_active?: boolean;
  creator_id?: string;
};

type CatalogCreator = {
  creator_id: string;
  creator_name: string;
  is_active?: boolean;
};

type Catalog = {
  products: { product_id: string; product_name: string; selling_price: number }[];
  variants: { product_id: string; variant_id: string; size: string; selling_price: number }[];
  users: { firebase_uid: string; full_name?: string; email?: string; phone?: string; default_pincode?: string }[];
  coupons?: CatalogCoupon[];
  creators?: CatalogCreator[];
};

const STATUSES = ['ENQUIRY_SENT', 'CONFIRMED', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED'];

export function AdminOrdersPanel() {
  return <OrdersBody />;
}

function OrdersBody() {
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [filterCoupon, setFilterCoupon] = useState('');
  const [filterCreator, setFilterCreator] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState<{ order: OrderRow; items: LineItem[] } | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [formError, setFormError] = useState('');
  const [quote, setQuote] = useState<{
    subtotal: number;
    discount_amount: number;
    shipping_amount: number;
    total_amount: number;
    coupon_reject_reason?: string;
  } | null>(null);
  const [quoteError, setQuoteError] = useState('');

  const loadList = useCallback(async () => {
    setLoading(true);
    setListError('');
    try {
      const q = new URLSearchParams();
      if (query.trim()) q.set('q', query.trim());
      if (status) q.set('status', status);
      if (filterCoupon.trim()) q.set('coupon', filterCoupon.trim());
      if (filterCreator.trim()) q.set('creator', filterCreator.trim());
      const path = '/api/admin/orders' + (q.size ? '?' + q.toString() : '');
      const data = (await authApi(path)) as { orders: OrderRow[] };
      setOrders(data.orders || []);
    } catch (e) {
      setListError((e as { message?: string }).message || 'Orders couldn’t load.');
    } finally {
      setLoading(false);
    }
  }, [query, status, filterCoupon, filterCreator]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const loadCatalog = async () => {
    const cat = (await authApi('/api/admin/orders/catalog')) as Catalog;
    setCatalog(cat);
    return cat;
  };

  const openOrder = async (orderId: string) => {
    setCreating(false);
    setSelected(orderId);
    await loadCatalog();
    const data = (await authApi('/api/admin/orders/' + encodeURIComponent(orderId))) as {
      order: OrderRow;
      items: LineItem[];
    };
    setDetail({
      order: data.order,
      items: data.items.map((i) => ({
        ...i,
        quantity: Number(i.quantity) || 1,
        excluded: String(i.product_name || '').startsWith('(Removed)'),
      })),
    });
  };

  const openCreate = async () => {
    setCreating(true);
    setSelected('new');
    await loadCatalog();
    setDetail({
      order: { order_id: '', order_status: 'CONFIRMED', channel: 'MANUAL', shipping_amount: 0 },
      items: [{ product_id: '', quantity: 1, unit_price: 0, line_total: 0 }],
    });
  };

  const refreshQuote = useCallback(async (items: LineItem[], order: OrderRow) => {
    if (!items.some((i) => i.product_id && !i.excluded)) {
      setQuote(null);
      setQuoteError('');
      return;
    }
    try {
      setQuoteError('');
      const r = (await authApi('/api/admin/orders/quote', {
        method: 'POST',
        body: {
          items: items.map((i) => ({
            product_id: i.product_id,
            size: i.size,
            quantity: i.quantity,
            order_item_id: i.order_item_id,
            excluded: i.excluded,
          })),
          coupon_code: order.coupon_code,
          coupon_id: order.coupon_id,
          shipping_amount: order.shipping_amount ?? 0,
        },
      })) as {
        subtotal: number;
        discount_amount: number;
        shipping_amount: number;
        total_amount: number;
        coupon_reject_reason?: string;
      };
      setQuote(r);
    } catch (e) {
      setQuote(null);
      setQuoteError((e as { message?: string }).message || 'Quote failed.');
    }
  }, []);

  useEffect(() => {
    if (!detail) return;
    void refreshQuote(detail.items, detail.order);
  }, [detail, refreshQuote]);

  const save = async () => {
    if (!detail) return;
    setFormError('');
    const path = creating ? '/api/admin/orders' : '/api/admin/orders/' + encodeURIComponent(detail.order.order_id);
    try {
      await authApi(path, {
        method: creating ? 'POST' : 'PATCH',
        body: { ...detail.order, items: detail.items },
      });
      setSelected(null);
      setCreating(false);
      await loadList();
    } catch (e) {
      setFormError((e as { message?: string }).message || 'Save failed.');
    }
  };

  return (
    <>
      <AdminPageHead title="Orders">
        <button type="button" className="btn btn-gold" onClick={() => void openCreate()}>
          + New order
        </button>
      </AdminPageHead>

      {listError ? (
        <p className="adm-banner" role="alert">
          {listError}
        </p>
      ) : null}

      <div className="adm-tools">
        <label className="adm-search">
          Search
          <input
            type="search"
            placeholder="Order id, customer, phone, email"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label className="adm-search">
          Coupon
          <input
            type="search"
            placeholder="Filter by code"
            value={filterCoupon}
            onChange={(e) => setFilterCoupon(e.target.value)}
          />
        </label>
        <label className="adm-search">
          Creator id
          <input
            type="search"
            placeholder="Filter by creator"
            value={filterCreator}
            onChange={(e) => setFilterCreator(e.target.value)}
          />
        </label>
        <div className="adm-filters" role="group" aria-label="Filter by status">
          <button type="button" aria-pressed={!status} onClick={() => setStatus('')}>
            All
          </button>
          {STATUSES.map((s) => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}>
              {s}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <AdminTableSkeleton
          columns={9}
          labels={['Order', 'Date (IST)', 'Customer', 'Items', 'Totals', 'Status', 'Coupon / Creator', 'Channel', '']}
        />
      ) : (
      <div className="adm-list">
        {!orders.length ? (
          <p className="adm-empty">No orders yet.</p>
        ) : (
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Order</th>
                <th scope="col">Date (IST)</th>
                <th scope="col">Customer</th>
                <th scope="col">Items</th>
                <th scope="col">Totals</th>
                <th scope="col">Status</th>
                <th scope="col">Coupon / Creator</th>
                <th scope="col">Channel</th>
                <th scope="col">
                  <span className="sr">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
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
                  <td data-label="Items">{o.item_count ?? '—'}</td>
                  <td data-label="Totals">
                    ₹{o.subtotal} − ₹{o.discount_amount} + ₹{o.shipping_amount} = <strong>₹{o.total_amount}</strong>
                  </td>
                  <td data-label="Status">
                    <span className="adm-badge">{o.order_status}</span>
                  </td>
                  <td data-label="Coupon / Creator">
                    {o.coupon_code || '—'}
                    {o.creator_id ? <span className="adm-sub">{o.creator_id}</span> : null}
                  </td>
                  <td data-label="Channel">{o.channel}</td>
                  <td className="adm-actions">
                    <button type="button" className="btn btn-line" onClick={() => void openOrder(o.order_id)}>
                      View / Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      )}

      {selected && !detail ? (
        <AdminWaitModal
          label="Loading order…"
          onClose={() => {
            setSelected(null);
            setCreating(false);
            setDetail(null);
          }}
        />
      ) : null}

      {selected && detail ? (
          <AdminFormModal
            title={creating ? 'New order' : 'Order ' + detail.order.order_id}
            error={formError}
            wide
            onClose={() => {
              setSelected(null);
              setCreating(false);
              setDetail(null);
            }}
            onSubmit={() => void save()}
            footer={
              <>
                <button
                  type="button"
                  className="btn btn-line"
                  onClick={() => {
                    setSelected(null);
                    setCreating(false);
                    setDetail(null);
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-gold">
                  Save order
                </button>
              </>
            }
          >
            <p className="adm-help">
              Removed lines stay in EXEQRA with zero value and “(Removed)” in the name; they are excluded from totals.
            </p>
            <fieldset className="adm-fs">
              <legend>Customer</legend>
              <CustomerFields catalog={catalog} detail={detail} setDetail={setDetail} />
            </fieldset>
            <OrderLinesEditor catalog={catalog} detail={detail} setDetail={setDetail} />
            <fieldset className="adm-fs">
              <legend>Totals &amp; status</legend>
              <div className="adm-grid">
                <div className="field">
                  <label>Status</label>
                  <select
                    value={detail.order.order_status || 'CONFIRMED'}
                    onChange={(e) => setDetail({ ...detail, order: { ...detail.order, order_status: e.target.value } })}
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <CouponCreatorFields catalog={catalog} detail={detail} setDetail={setDetail} />
                <div className="field">
                  <label>Shipping (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={detail.order.shipping_amount ?? 0}
                    onChange={(e) =>
                      setDetail({
                        ...detail,
                        order: { ...detail.order, shipping_amount: Number(e.target.value) || 0 },
                      })
                    }
                  />
                </div>
                <div className="field adm-wide">
                  <label>Notes</label>
                  <textarea
                    rows={3}
                    value={detail.order.notes || ''}
                    onChange={(e) => setDetail({ ...detail, order: { ...detail.order, notes: e.target.value } })}
                  />
                </div>
              </div>
              {quoteError ? (
                <p className="adm-banner" role="alert">
                  {quoteError}
                </p>
              ) : null}
              {quote ? (
                <p className="adm-help">
                  Preview: subtotal ₹{quote.subtotal}, discount ₹{quote.discount_amount}, shipping ₹{quote.shipping_amount}, total ₹
                  {quote.total_amount}
                  {quote.coupon_reject_reason ? ' — ' + quote.coupon_reject_reason : ''}
                </p>
              ) : null}
            </fieldset>
            <fieldset className="adm-fs">
              <legend>Tracking</legend>
              <p className="adm-help">Shown to the customer on their order once filled in.</p>
              <div className="adm-grid">
                {(
                  [
                    ['tracking_courier', 'Courier', 'text', 'e.g. Delhivery'],
                    ['tracking_number', 'Tracking number', 'text', 'AWB or consignment number'],
                    ['tracking_url', 'Tracking link', 'url', 'https://'],
                    ['tracking_eta', 'Estimated delivery', 'date', ''],
                  ] as const
                ).map(([key, label, type, placeholder]) => (
                  <div className="field" key={key}>
                    <label htmlFor={'adm-' + key}>{label}</label>
                    <input
                      id={'adm-' + key}
                      type={type === 'date' && detail.order[key] && !/^\d{4}-\d{2}-\d{2}$/.test(detail.order[key] || '') ? 'text' : type}
                      placeholder={placeholder}
                      value={detail.order[key] || ''}
                      onChange={(e) => setDetail({ ...detail, order: { ...detail.order, [key]: e.target.value } })}
                    />
                  </div>
                ))}
              </div>
            </fieldset>
          </AdminFormModal>
      ) : null}
    </>
  );
}

function CustomerFields({
  catalog,
  detail,
  setDetail,
}: {
  catalog: Catalog | null;
  detail: { order: OrderRow; items: LineItem[] };
  setDetail: (v: { order: OrderRow; items: LineItem[] }) => void;
}) {
  const users = catalog?.users || [];

  return (
    <div className="adm-grid">
      {catalog ? (
        <div className="field adm-wide">
          <AdminSearchSelect
            label="Link user (optional)"
            value={detail.order.firebase_uid || ''}
            emptyLabel="Guest (no Firebase uid)"
            placeholder="Search name, email, phone, uid"
            options={users.map((u) => ({
              value: u.firebase_uid,
              label: u.full_name || u.email || u.phone || u.firebase_uid,
              hint: [u.email, u.phone, u.firebase_uid].filter(Boolean).join(' · '),
            }))}
            onChange={(uid) => {
              if (!uid) {
                setDetail({
                  ...detail,
                  order: { ...detail.order, firebase_uid: '' },
                });
                return;
              }
              const u = users.find((x) => x.firebase_uid === uid);
              setDetail({
                ...detail,
                order: {
                  ...detail.order,
                  firebase_uid: u?.firebase_uid,
                  customer_name: u?.full_name || detail.order.customer_name,
                  customer_phone: u?.phone,
                  customer_email: u?.email,
                  pincode: u?.default_pincode,
                },
              });
            }}
          />
        </div>
      ) : null}
      <div className="field">
        <label>Name</label>
        <input
          value={detail.order.customer_name || ''}
          onChange={(e) => setDetail({ ...detail, order: { ...detail.order, customer_name: e.target.value } })}
        />
      </div>
      <div className="field">
        <label>Phone</label>
        <input
          value={detail.order.customer_phone || ''}
          onChange={(e) => setDetail({ ...detail, order: { ...detail.order, customer_phone: e.target.value } })}
        />
      </div>
      <div className="field">
        <label>Email</label>
        <input
          value={detail.order.customer_email || ''}
          onChange={(e) => setDetail({ ...detail, order: { ...detail.order, customer_email: e.target.value } })}
        />
      </div>
      <div className="field adm-wide">
        <label>Address</label>
        <input
          value={detail.order.shipping_address || ''}
          onChange={(e) => setDetail({ ...detail, order: { ...detail.order, shipping_address: e.target.value } })}
        />
      </div>
      <div className="field">
        <label>City</label>
        <input
          value={detail.order.city || ''}
          onChange={(e) => setDetail({ ...detail, order: { ...detail.order, city: e.target.value } })}
        />
      </div>
      <div className="field">
        <label>Pincode</label>
        <input
          value={detail.order.pincode || ''}
          onChange={(e) => setDetail({ ...detail, order: { ...detail.order, pincode: e.target.value } })}
        />
      </div>
    </div>
  );
}

function CouponCreatorFields({
  catalog,
  detail,
  setDetail,
}: {
  catalog: Catalog | null;
  detail: { order: OrderRow; items: LineItem[] };
  setDetail: (v: { order: OrderRow; items: LineItem[] }) => void;
}) {
  const coupons = catalog?.coupons || [];
  const creators = catalog?.creators || [];
  const selectedCoupon =
    coupons.find(
      (c) =>
        (detail.order.coupon_id && c.coupon_id === detail.order.coupon_id) ||
        (detail.order.coupon_code && c.code === detail.order.coupon_code),
    ) || null;
  const couponCreatorId = selectedCoupon?.creator_id;
  const showCreatorHint = Boolean(couponCreatorId && !detail.order.creator_id);

  const couponSelectValue =
    detail.order.coupon_id || coupons.find((c) => c.code === detail.order.coupon_code)?.coupon_id || '';

  return (
    <>
      <div className="field">
        <AdminSearchSelect
          label="Coupon"
          value={couponSelectValue}
          emptyLabel="No coupon"
          placeholder="Search coupon code"
          options={coupons.map((c) => {
            const disc =
              c.discount_value != null
                ? `${c.discount_value}${c.discount_type === 'FIXED' ? ' INR' : '%'}`
                : '';
            return {
              value: c.coupon_id,
              label: c.code,
              hint: [c.coupon_type, disc, c.is_active === false ? 'inactive' : ''].filter(Boolean).join(' · '),
            };
          })}
          onChange={(v) => {
            if (!v) {
              setDetail({
                ...detail,
                order: { ...detail.order, coupon_id: '', coupon_code: '' },
              });
              return;
            }
            const c = coupons.find((x) => x.coupon_id === v || x.code === v);
            setDetail({
              ...detail,
              order: {
                ...detail.order,
                coupon_id: c?.coupon_id,
                coupon_code: c?.code,
              },
            });
          }}
        />
      </div>
      <div className="field">
        <AdminSearchSelect
          label="Creator"
          value={detail.order.creator_id || ''}
          emptyLabel="No creator"
          placeholder="Search creator"
          options={creators.map((c) => ({
            value: c.creator_id,
            label: c.creator_name,
            hint: c.creator_id + (c.is_active === false ? ' · inactive' : ''),
          }))}
          onChange={(creator_id) =>
            setDetail({
              ...detail,
              order: { ...detail.order, creator_id },
            })
          }
        />
      </div>
      {showCreatorHint ? (
        <p className="adm-help adm-wide">
          This coupon is tied to creator {couponCreatorId}; that creator will be attributed unless you pick another.
        </p>
      ) : null}
    </>
  );
}

function OrderLinesEditor({
  catalog,
  detail,
  setDetail,
}: {
  catalog: Catalog | null;
  detail: { order: OrderRow; items: LineItem[] };
  setDetail: (v: { order: OrderRow; items: LineItem[] }) => void;
}) {
  return (
    <fieldset className="adm-fs">
      <legend>Lines</legend>
      {detail.items.map((line, idx) => (
        <div key={line.order_item_id || idx} className="adm-grid" style={{ marginBottom: '1rem' }}>
          <div className="field">
            <AdminSearchSelect
              label="Product"
              value={line.product_id}
              emptyLabel="Choose a jersey"
              placeholder="Search jersey or team"
              allowEmpty
              options={(catalog?.products || []).map((p) => ({
                value: p.product_id,
                label: p.product_name,
                hint: '₹' + p.selling_price,
              }))}
              onChange={(product_id) => {
                const items = [...detail.items];
                items[idx] = { ...items[idx], product_id, size: '' };
                setDetail({ ...detail, items });
              }}
            />
          </div>
          <div className="field">
            <label>Size</label>
            <select
              value={line.size || ''}
              onChange={(e) => {
                const items = [...detail.items];
                items[idx] = { ...items[idx], size: e.target.value };
                setDetail({ ...detail, items });
              }}
            >
              <option value="">—</option>
              {(catalog?.variants || [])
                .filter((v) => v.product_id === line.product_id)
                .map((v) => (
                  <option key={v.variant_id} value={v.size}>
                    {v.size} (₹{v.selling_price})
                  </option>
                ))}
            </select>
          </div>
          <div className="field">
            <label>Qty</label>
            <input
              type="number"
              min={1}
              value={line.quantity}
              onChange={(e) => {
                const items = [...detail.items];
                items[idx] = { ...items[idx], quantity: Number(e.target.value) || 1 };
                setDetail({ ...detail, items });
              }}
            />
          </div>
          <label className="adm-check">
            <input
              type="checkbox"
              checked={!!line.excluded}
              onChange={(e) => {
                const items = [...detail.items];
                items[idx] = { ...items[idx], excluded: e.target.checked };
                setDetail({ ...detail, items });
              }}
            />
            <span>Removed from order</span>
          </label>
        </div>
      ))}
      <button
        type="button"
        className="btn btn-line"
        onClick={() =>
          setDetail({
            ...detail,
            items: [...detail.items, { product_id: '', quantity: 1, unit_price: 0, line_total: 0 }],
          })
        }
      >
        + Add line
      </button>
    </fieldset>
  );
}