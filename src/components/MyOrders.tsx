'use client';

import { useCatalog } from '@/components/providers/CatalogProvider';
import { authApi, authProblem, fullPhone } from '@/lib/auth-client';
import { initials, money } from '@/lib/format';
import {
  filterOrders,
  itemCount,
  itemCountLabel,
  NO_FILTERS,
  periodOptions,
  STATUS_FILTERS,
  statusGroup,
  statusLabel,
  STEPS,
  stepIndex,
  type MyOrder,
  type MyOrderItem,
  type OrderFilters,
  type OrderSort,
} from '@/lib/my-orders';
import { safeLink } from '@/lib/order-extras';
import { storeConfig } from '@/lib/store-config';
import type { CatalogProduct } from '@/lib/types/product';
import { waLink } from '@/lib/whatsapp';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const PAGE = 10;
const THUMBS = 3;
const HASH = '#orders/';

const REASONS = ['Ordered by mistake', 'Wrong size or item', 'Found it cheaper elsewhere', 'Delivery is taking too long', 'Changed my mind'];

function dayLabel(at?: string, withTime = false) {
  const d = new Date(at || '');
  if (Number.isNaN(+d)) return '';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime && { hour: 'numeric', minute: '2-digit' }),
  });
}

function etaLabel(eta: string) {
  return /^\d{4}-\d{2}-\d{2}/.test(eta) ? dayLabel(eta.length === 10 ? eta + 'T12:00:00' : eta) || eta : eta;
}

const itemName = (i: MyOrderItem) => i.product_name || 'Jersey';
const itemMeta = (i: MyOrderItem) =>
  [i.size ? 'Size ' + i.size : '', i.color || '', 'Qty ' + (i.quantity || 1)].filter(Boolean).join(' · ');

const helpLink = (o: MyOrder) => waLink(storeConfig.whatsappNumber, 'Hi! I need help with my order ' + o.order_number + '.');

function hashOrder() {
  const h = location.hash;
  if (!h.startsWith(HASH)) return '';
  try {
    return decodeURIComponent(h.slice(HASH.length));
  } catch {
    return '';
  }
}

type Lookup = (i: MyOrderItem) => CatalogProduct | undefined;

function Thumb({ item, product, className = '' }: { item: MyOrderItem; product?: CatalogProduct; className?: string }) {
  const media = product?.media?.find((m) => !m.video && (m.thumb || m.src));
  const src = item.image || media?.thumb || product?.image || '';
  const [broken, setBroken] = useState('');
  return (
    <span className={'mo-thumb ' + className}>
      {src && broken !== src ? (
        <img src={src} alt="" width={80} height={100} loading="lazy" decoding="async" onError={() => setBroken(src)} />
      ) : (
        <span className="mo-thumb-blank" aria-hidden="true">
          {initials(itemName(item))}
        </span>
      )}
    </span>
  );
}

function Status({ status }: { status?: string }) {
  return <span className={'mo-status is-' + statusGroup(status)}>{statusLabel(status)}</span>;
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 1800);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <button
      type="button"
      className="mo-copy"
      aria-label={done ? 'Copied' : 'Copy ' + label}
      onClick={() => navigator.clipboard?.writeText(value).then(() => setDone(true), () => {})}
    >
      {done ? 'Copied' : 'Copy'}
    </button>
  );
}

function OrderCard({ order, lookup, onOpen }: { order: MyOrder; lookup: Lookup; onOpen: () => void }) {
  const items = order.items || [];
  const count = itemCount(order);
  const shown = items.slice(0, THUMBS);
  const rest = items.slice(THUMBS);
  const tracking = order.tracking;
  return (
    <li
      className={'mo-card is-' + statusGroup(order.order_status)}
      data-order={order.order_number}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('a,button')) return;
        if (window.getSelection()?.toString()) return;
        onOpen();
      }}
    >
      <div className="mo-card-head">
        <div className="mo-card-id">
          <p className="mo-kicker">Order</p>
          <h4>{order.order_number}</h4>
          {order.placed_at ? <p className="mo-date">Placed {dayLabel(order.placed_at)}</p> : null}
        </div>
        <Status status={order.order_status} />
      </div>

      <div className="mo-card-body">
        {shown.length ? (
          <ul className="mo-thumbs" aria-label="Items in this order">
            {shown.map((item, idx) => (
              <li key={idx} className="mo-tip-wrap" tabIndex={0} aria-label={itemName(item) + ', ' + itemMeta(item)}>
                <Thumb item={item} product={lookup(item)} />
                <span className="mo-tip" role="tooltip">
                  <strong>{itemName(item)}</strong>
                  <span>{itemMeta(item)}</span>
                </span>
              </li>
            ))}
            {rest.length ? (
              <li className="mo-tip-wrap" tabIndex={0}>
                <span className="mo-more">+{rest.length} more</span>
                <span className="mo-tip" role="tooltip">
                  {rest.slice(0, 5).map((item, idx) => (
                    <span key={idx}>{itemName(item)}</span>
                  ))}
                  {rest.length > 5 ? <span>and {rest.length - 5} others</span> : null}
                </span>
              </li>
            ) : null}
          </ul>
        ) : null}
        <div className="mo-card-what">
          {count ? <p className="mo-count">{itemCountLabel(count)}</p> : null}
          {items[0] ? (
            <p className="mo-lead">
              {itemName(items[0])}
              {items.length > 1 ? ' and more' : ''}
            </p>
          ) : null}
          {tracking ? (
            <p className="mo-track-hint">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 6h11v10H3zM14 10h4l3 3v3h-7zM7 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm10 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />
              </svg>
              {[tracking.courier || 'Tracking added', tracking.number].filter(Boolean).join(' · ')}
            </p>
          ) : null}
        </div>
        <div className="mo-card-total">
          {order.total_amount != null ? (
            <>
              <p className="mo-kicker">Total</p>
              <strong>{money(order.total_amount)}</strong>
            </>
          ) : null}
          {order.discount_amount ? (
            <p className="mo-saved">
              Saved {money(order.discount_amount)}
              {order.coupon_code ? ' with ' + order.coupon_code : ''}
            </p>
          ) : order.coupon_code ? (
            <p className="mo-saved">Coupon {order.coupon_code}</p>
          ) : null}
        </div>
      </div>

      <div className="mo-card-foot">
        <a className="link" target="_blank" rel="noopener" href={helpLink(order)}>
          Need help on WhatsApp
        </a>
        <button type="button" className="mo-view" onClick={onOpen} aria-label={'View order ' + order.order_number}>
          View order
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      </div>
    </li>
  );
}

function CancelOrder({ order, onCancelled }: { order: MyOrder; onCancelled: (o: MyOrder) => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) field.current?.focus();
  }, [open]);

  if (!open) {
    return (
      <button type="button" className="mo-cancel-open" onClick={() => setOpen(true)}>
        Cancel order
      </button>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = note.trim();
    if (value.length < 3) {
      setError('Tell us why you’re cancelling.');
      field.current?.focus();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = await authApi('/api/me/orders/cancel', { method: 'POST', body: { order_number: order.order_number, note: value } });
      onCancelled(data.order as MyOrder);
    } catch (err) {
      setError(authProblem(err as { code?: string; message?: string }));
      setBusy(false);
    }
  };

  return (
    <form className="mo-cancel" onSubmit={submit} noValidate>
      <h5>Cancel this order?</h5>
      <p className="mo-muted">
        {order.order_status === 'PAID'
          ? 'This order is paid. We’ll contact you on WhatsApp about your refund.'
          : 'Once cancelled, this order can’t be reopened.'}
      </p>
      <div className="mo-reasons" role="group" aria-label="Common reasons">
        {REASONS.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={note === r}
            onClick={() => {
              setNote(r);
              setError('');
            }}
          >
            {r}
          </button>
        ))}
      </div>
      <div className="field">
        <label htmlFor="mo-cancel-note">
          Cancellation note <span aria-hidden="true">{note.length}/500</span>
        </label>
        <textarea
          id="mo-cancel-note"
          ref={field}
          rows={3}
          maxLength={500}
          required
          placeholder="Why are you cancelling?"
          value={note}
          aria-invalid={error ? true : undefined}
          aria-describedby="mo-cancel-error"
          onChange={(e) => {
            setNote(e.target.value);
            setError('');
          }}
        />
        <p className="error" id="mo-cancel-error" role="alert">
          {error}
        </p>
      </div>
      <div className="mo-cancel-do">
        <button type="submit" className="btn mo-danger" disabled={busy}>
          {busy ? 'Cancelling…' : 'Confirm cancellation'}
        </button>
        <button
          type="button"
          className="btn btn-line"
          disabled={busy}
          onClick={() => {
            setOpen(false);
            setError('');
          }}
        >
          Keep order
        </button>
      </div>
    </form>
  );
}

function OrderDetail({
  order,
  lookup,
  onBack,
  onChange,
}: {
  order: MyOrder;
  lookup: Lookup;
  onBack: () => void;
  onChange: (o: MyOrder) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  const items = order.items || [];
  const count = itemCount(order);
  const group = statusGroup(order.order_status);
  const step = stepIndex(order.order_status);
  const tracking = order.tracking;
  const trackUrl = safeLink(tracking?.url);
  const delivery = order.delivery;
  const itemsTotal = items.reduce((s, i) => s + (Number(i.line_total) || 0), 0);
  const subtotal = order.subtotal ?? (itemsTotal || undefined);
  const active = group === 'pending' || group === 'processing' || group === 'shipped';

  return (
    <article className="mo-detail" aria-labelledby="mo-detail-title">
      <button type="button" className="mo-back" onClick={onBack}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19 12H5M11 6l-6 6 6 6" />
        </svg>
        All orders
      </button>

      <header className="mo-hero">
        <div>
          <p className="mo-kicker">Order details</p>
          <div className="mo-hero-id">
            <h4 id="mo-detail-title" ref={heading} tabIndex={-1}>
              {order.order_number}
            </h4>
            <CopyButton value={order.order_number} label="order number" />
          </div>
          <p className="mo-hero-meta">
            {[order.placed_at ? 'Placed ' + dayLabel(order.placed_at, true) : '', count ? itemCountLabel(count) : '']
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <div className="mo-hero-side">
          <Status status={order.order_status} />
          {order.total_amount != null ? <strong>{money(order.total_amount)}</strong> : null}
        </div>
      </header>

      {notice ? (
        <p className="mo-notice" role="status">
          {notice}
        </p>
      ) : null}

      {step >= 0 ? (
        <ol className="mo-steps" aria-label="Order progress">
          {STEPS.map((s, idx) => (
            <li
              key={s}
              className={idx < step || (idx === step && group === 'delivered') ? 'is-done' : idx === step ? 'is-now' : ''}
              aria-current={idx === step ? 'step' : undefined}
            >
              <span className="mo-dot" aria-hidden="true" />
              {s}
            </li>
          ))}
        </ol>
      ) : (
        <section className="mo-panel mo-cancelled">
          <h5>Order {statusLabel(order.order_status).toLowerCase()}</h5>
          {order.cancellation?.at ? <p className="mo-muted">{dayLabel(order.cancellation.at, true)}</p> : null}
          {order.cancellation?.note ? <blockquote>{order.cancellation.note}</blockquote> : null}
        </section>
      )}

      <div className="mo-detail-grid">
        <div className="mo-detail-main">
          {tracking ? (
            <section className="mo-panel mo-tracking">
              <h5>Tracking details</h5>
              <dl>
                {tracking.courier ? (
                  <div>
                    <dt>Courier</dt>
                    <dd>{tracking.courier}</dd>
                  </div>
                ) : null}
                {tracking.number ? (
                  <div>
                    <dt>Tracking number</dt>
                    <dd>
                      {tracking.number} <CopyButton value={tracking.number} label="tracking number" />
                    </dd>
                  </div>
                ) : null}
                {tracking.eta ? (
                  <div>
                    <dt>Estimated delivery</dt>
                    <dd>{etaLabel(tracking.eta)}</dd>
                  </div>
                ) : null}
              </dl>
              {trackUrl ? (
                <a className="btn btn-gold" href={trackUrl} target="_blank" rel="noopener noreferrer">
                  Track shipment
                </a>
              ) : null}
            </section>
          ) : null}

          <section className="mo-panel">
            <h5>Items{count ? ' (' + count + ')' : ''}</h5>
            {items.length ? (
              <ul className="mo-lines">
                {items.map((item, idx) => {
                  const product = lookup(item);
                  const path = product?.path || (item.slug ? 'jerseys/' + item.slug + '/' : '');
                  const href = path && product?.hasPage !== false ? (path.startsWith('/') ? path : '/' + path) : '';
                  return (
                    <li key={idx}>
                      <Thumb item={item} product={product} className="is-large" />
                      <div className="mo-line-what">
                        {href ? (
                          <Link href={href}>{itemName(item)}</Link>
                        ) : (
                          <strong>{itemName(item)}</strong>
                        )}
                        <span className="mo-muted">{itemMeta(item)}</span>
                        {item.unit_price != null && (item.quantity || 1) > 1 ? (
                          <span className="mo-muted">{money(item.unit_price)} each</span>
                        ) : null}
                      </div>
                      {item.line_total != null ? <strong className="mo-line-price">{money(item.line_total)}</strong> : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mo-muted">Item details aren’t available for this order.</p>
            )}
          </section>
        </div>

        <aside className="mo-detail-side">
          <section className="mo-panel">
            <h5>Payment summary</h5>
            <dl className="mo-sum">
              {subtotal != null ? (
                <div>
                  <dt>Subtotal</dt>
                  <dd>{money(subtotal)}</dd>
                </div>
              ) : null}
              {order.discount_amount || order.coupon_code ? (
                <div className="is-off">
                  <dt>{order.coupon_code ? 'Coupon ' + order.coupon_code : 'Discount'}</dt>
                  <dd>{order.discount_amount ? '−' + money(order.discount_amount) : 'Applied'}</dd>
                </div>
              ) : null}
              {order.shipping_amount != null ? (
                <div>
                  <dt>Shipping</dt>
                  <dd>{order.shipping_amount ? money(order.shipping_amount) : 'Free'}</dd>
                </div>
              ) : null}
              {order.total_amount != null ? (
                <div className="is-total">
                  <dt>Total</dt>
                  <dd>{money(order.total_amount)}</dd>
                </div>
              ) : null}
            </dl>
          </section>

          {delivery ? (
            <section className="mo-panel">
              <h5>Delivery details</h5>
              <address className="mo-address">
                {delivery.name ? <strong>{delivery.name}</strong> : null}
                {delivery.line ? <span>{delivery.line}</span> : null}
                {delivery.city || delivery.pincode ? (
                  <span>{[delivery.city, delivery.pincode].filter(Boolean).join(' – ')}</span>
                ) : null}
                {delivery.phone ? <span>{fullPhone(delivery.phone)}</span> : null}
                {delivery.email ? <span>{delivery.email}</span> : null}
              </address>
            </section>
          ) : null}

          <section className="mo-panel mo-actions">
            <h5>Manage order</h5>
            <a className="btn btn-line btn-full" target="_blank" rel="noopener" href={helpLink(order)}>
              Need help on WhatsApp
            </a>
            {order.can_cancel ? (
              <CancelOrder
                key={order.order_number}
                order={order}
                onCancelled={(o) => {
                  onChange(o);
                  setNotice('Your order has been cancelled.');
                  heading.current?.focus();
                }}
              />
            ) : active ? (
              <p className="mo-muted">
                {group === 'shipped'
                  ? 'This order has shipped and can’t be cancelled here. Message us on WhatsApp for help.'
                  : 'To cancel this order, message us on WhatsApp.'}
              </p>
            ) : null}
          </section>
        </aside>
      </div>
    </article>
  );
}

export function MyOrders({ onCount }: { onCount?: (n: number) => void }) {
  const { catalog } = useCatalog();
  const [orders, setOrders] = useState<MyOrder[] | null>(null);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState<OrderFilters>(NO_FILTERS);
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const lastOpened = useRef('');
  const pushed = useRef(false);

  const load = useCallback(async () => {
    setOrders(null);
    setError('');
    try {
      const data = await authApi('/api/me/orders');
      const list = (Array.isArray(data.orders) ? data.orders : []) as MyOrder[];
      setOrders(list);
      onCount?.(list.length);
    } catch (e) {
      setError(authProblem(e as { code?: string; message?: string }));
    }
  }, [onCount]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const sync = () => {
      const next = hashOrder();
      if (!next) pushed.current = false;
      setSelected(next);
    };
    sync();
    addEventListener('hashchange', sync);
    addEventListener('popstate', sync);
    addEventListener('account-tab', sync);
    return () => {
      removeEventListener('hashchange', sync);
      removeEventListener('popstate', sync);
      removeEventListener('account-tab', sync);
    };
  }, []);

  const open = (id: string) => {
    lastOpened.current = id;
    history.pushState(history.state, '', HASH + encodeURIComponent(id));
    pushed.current = true;
    setSelected(id);
    requestAnimationFrame(() => root.current?.scrollIntoView({ block: 'start' }));
  };

  const back = () => {
    if (pushed.current && hashOrder()) {
      pushed.current = false;
      history.back();
    } else {
      history.replaceState(history.state, '', '#orders');
    }
    setSelected('');
  };

  useEffect(() => {
    if (selected || !lastOpened.current) return;
    const id = lastOpened.current;
    lastOpened.current = '';
    const card = [...(root.current?.querySelectorAll<HTMLElement>('[data-order]') || [])].find((el) => el.dataset.order === id);
    const target = card?.querySelector<HTMLElement>('.mo-view');
    if (target) {
      card?.scrollIntoView({ block: 'center' });
      target.focus({ preventScroll: true });
    }
  }, [selected]);

  const lookup = useMemo<Lookup>(() => {
    const bySlug = new Map<string, CatalogProduct>();
    const byName = new Map<string, CatalogProduct>();
    for (const p of catalog?.products || []) {
      if (p.slug) bySlug.set(p.slug, p);
      if (p.name) byName.set(p.name.toLowerCase(), p);
    }
    return (i) => (i.slug ? bySlug.get(i.slug) : undefined) || byName.get((i.product_name || '').toLowerCase());
  }, [catalog]);

  const all = orders || [];
  const visible = useMemo(() => filterOrders(orders || [], filters), [orders, filters]);
  const counts = useMemo(() => {
    const base = filterOrders(orders || [], { ...filters, status: 'all' });
    const c: Record<string, number> = { all: base.length };
    for (const o of base) {
      const g = statusGroup(o.order_status);
      c[g] = (c[g] || 0) + 1;
    }
    return c;
  }, [orders, filters]);
  const periods = useMemo(() => periodOptions(orders || []), [orders]);

  const set = (patch: Partial<OrderFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setLimit(PAGE);
  };
  const filtered = Boolean(filters.query.trim()) || filters.status !== 'all' || filters.period !== 'any';

  if (error) {
    return (
      <div className="hub-empty is-error">
        <p className="hub-empty-title">Your orders couldn’t load</p>
        <p className="error" role="alert">
          {error}
        </p>
        <button type="button" className="btn btn-line" onClick={() => void load()}>
          Try again
        </button>
      </div>
    );
  }

  if (!orders) {
    return (
      <div className="mo" role="status">
        <span className="sr">Loading your orders…</span>
        <div className="mo-skeleton" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </div>
    );
  }

  if (!all.length) {
    return (
      <div className="hub-empty">
        <p className="hub-empty-title">No orders yet</p>
        <p>When you order on WhatsApp and we confirm it, it shows up here with its status.</p>
        <Link className="btn" href="/jerseys/">
          Browse jerseys
        </Link>
      </div>
    );
  }

  const current = selected ? all.find((o) => o.order_number === selected) : undefined;
  const inFlight = all.filter((o) => ['pending', 'processing', 'shipped'].includes(statusGroup(o.order_status))).length;
  const delivered = all.filter((o) => statusGroup(o.order_status) === 'delivered').length;

  return (
    <div className="mo" ref={root}>
      {current ? (
        <OrderDetail
          key={current.order_number}
          order={current}
          lookup={lookup}
          onBack={back}
          onChange={(o) => setOrders((list) => (list || []).map((x) => (x.order_number === o.order_number ? o : x)))}
        />
      ) : (
        <>
          <dl className="mo-stats">
            <div>
              <dt>Total orders</dt>
              <dd>{all.length}</dd>
            </div>
            <div>
              <dt>In progress</dt>
              <dd>{inFlight}</dd>
            </div>
            <div>
              <dt>Delivered</dt>
              <dd>{delivered}</dd>
            </div>
          </dl>

          <div className="mo-filters" role="search" aria-label="Filter orders">
            <div className="mo-filter-row">
              <label className="mo-search">
                <span className="sr">Search orders</span>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="11" cy="11" r="6.5" />
                  <path d="m16 16 4.5 4.5" />
                </svg>
                <input
                  type="search"
                  placeholder="Search order number or jersey"
                  value={filters.query}
                  onChange={(e) => set({ query: e.target.value })}
                />
              </label>
              <label className="mo-select">
                <span>Period</span>
                <select value={filters.period} onChange={(e) => set({ period: e.target.value })}>
                  {periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mo-select">
                <span>Sort</span>
                <select value={filters.sort} onChange={(e) => set({ sort: e.target.value as OrderSort })}>
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="high">Highest total</option>
                  <option value="low">Lowest total</option>
                </select>
              </label>
            </div>
            <div className="mo-chips strip" role="group" aria-label="Filter by status">
              {STATUS_FILTERS.filter((s) => s.id === 'all' || counts[s.id] || filters.status === s.id).map((s) => (
                <button key={s.id} type="button" aria-pressed={filters.status === s.id} onClick={() => set({ status: s.id })}>
                  {s.label}
                  <span>{counts[s.id] || 0}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mo-results">
            <p role="status">
              {filtered ? visible.length + ' of ' + all.length + ' orders' : all.length + (all.length === 1 ? ' order' : ' orders')}
            </p>
            {filtered ? (
              <button type="button" className="link" onClick={() => set({ ...NO_FILTERS, sort: filters.sort })}>
                Clear filters
              </button>
            ) : null}
          </div>

          {visible.length ? (
            <ul className="mo-list">
              {visible.slice(0, limit).map((o) => (
                <OrderCard key={o.order_number} order={o} lookup={lookup} onOpen={() => open(o.order_number)} />
              ))}
            </ul>
          ) : (
            <div className="hub-empty">
              <p className="hub-empty-title">No orders match</p>
              <p>Try another search, status or time period.</p>
              <button type="button" className="btn btn-line" onClick={() => set(NO_FILTERS)}>
                Clear filters
              </button>
            </div>
          )}

          {visible.length > limit ? (
            <div className="mo-pager">
              <button type="button" className="btn btn-line" onClick={() => setLimit((l) => l + PAGE)}>
                Show more orders
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
