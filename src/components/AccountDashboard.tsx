'use client';

import { useAuth } from '@/components/providers/AuthProvider';
import { authApi, signOutUser } from '@/lib/auth-client';
import { initials, money } from '@/lib/format';
import Link from 'next/link';
import { useEffect, useState } from 'react';

export function AccountDashboard() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [orders, setOrders] = useState<{ orders?: { order_number?: string; total_amount?: number; status?: string }[] } | null>(null);
  const [tab, setTab] = useState('orders');

  useEffect(() => {
    authApi('/api/me/profile')
      .then(setProfile)
      .catch(() => setProfile(null));
    authApi('/api/me/orders')
      .then(setOrders)
      .catch(() => setOrders(null));
  }, []);

  const name = String(profile?.display_name || user?.displayName || 'Account');
  const email = user?.email || String(profile?.email || '');

  return (
    <div className="hub" data-member data-member-state="in">
      <header className="hub-head">
        <div className="hub-user">
          <span className="hub-avatar" aria-hidden="true">
            {initials(name)}
          </span>
          <div>
            <h1>{name}</h1>
            {email ? <p>{email}</p> : null}
          </div>
        </div>
        <button type="button" className="btn btn-line" onClick={() => signOutUser()}>
          Sign out
        </button>
      </header>
      <nav className="hub-tabs" aria-label="Account sections">
        {(['orders', 'profile'] as const).map((id) => (
          <button key={id} type="button" data-tab aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
            {id === 'orders' ? 'My orders' : 'Profile'}
          </button>
        ))}
      </nav>
      {tab === 'orders' ? (
        <section data-panel="orders">
          <h2>My orders</h2>
          {orders?.orders?.length ? (
            <ul className="orders">
              {orders.orders.map((o, i) => (
                <li key={o.order_number || i}>
                  <strong>{o.order_number || 'Order'}</strong>
                  <span>{o.status}</span>
                  {o.total_amount != null ? <span>{money(o.total_amount)}</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p>No orders on your account yet. Orders appear here after you sign in and we record your WhatsApp enquiry.</p>
          )}
          <p>
            <Link href="/help/#ordering">How ordering works</Link>
          </p>
        </section>
      ) : (
        <section data-panel="profile">
          <h2>Profile</h2>
          <dl>
            <div>
              <dt>Name</dt>
              <dd>{String(profile?.display_name || '—')}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{email || '—'}</dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>{String(profile?.phone || '—')}</dd>
            </div>
          </dl>
        </section>
      )}
    </div>
  );
}