'use client';

import { AuthGate } from '@/components/AuthGate';
import { authApi, signOutUser } from '@/lib/auth-client';
import { useEffect, useState } from 'react';

type AdminPayload = {
  user?: { email?: string; role?: string };
  campaigns?: Record<string, unknown>[];
  write_configured?: boolean;
  missing_write_env?: string[];
};

export function AdminConsole() {
  const [data, setData] = useState<AdminPayload | null>(null);
  const [state, setState] = useState<'loading' | 'in' | 'denied' | 'error'>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    authApi('/api/admin/matchday')
      .then((d) => {
        setData(d);
        setState('in');
      })
      .catch((e: { status?: number; message?: string }) => {
        if (e.status === 403) setState('denied');
        else if (e.status === 401) setState('loading');
        else {
          setError(e.message || 'Failed to load');
          setState('error');
        }
      });
  }, []);

  return (
    <AuthGate>
      <div className="admin" data-admin>
        {state === 'loading' ? <p data-admin-state="loading">Loading Matchday console…</p> : null}
        {state === 'denied' ? (
          <div data-admin-state="denied">
            <h1>Admin access required</h1>
            <p>This account doesn’t have admin access.</p>
            <button type="button" className="btn btn-line" onClick={() => signOutUser()}>
              Sign out
            </button>
          </div>
        ) : null}
        {state === 'error' ? (
          <AdminError message={error} onRetry={() => location.reload()} />
        ) : null}
        {state === 'in' && data ? (
          <div data-admin-state="in" data-admin-session>
            <header className="adm-head">
              <h1>Matchday campaigns</h1>
              <p>Signed in as {data.user?.email || 'admin'}</p>
              {data.write_configured === false ? (
                <p className="adm-banner" data-write-banner>
                  Saving is switched off until these environment variables are added: {(data.missing_write_env || []).join(', ')}.
                </p>
              ) : null}
            </header>
            <div data-admin-list>
              {(data.campaigns || []).length ? (
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Match</th>
                      <th>Status</th>
                      <th>Coupon</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.campaigns!.map((c, i) => (
                      <tr key={String(c.campaign_id || i)}>
                        <td>{String(c.match_title || '')}</td>
                        <td>{String(c.status || '')}</td>
                        <td>{String(c.coupon_code || '—')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="adm-empty">No Matchday campaigns yet.</p>
              )}
            </div>
            <p className="fine">Full create/edit flows use the same /api/admin/matchday endpoints as the static admin page.</p>
          </div>
        ) : null}
      </div>
    </AuthGate>
  );
}

function AdminError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div data-admin-state="error">
      <p data-load-error>{message}</p>
      <button type="button" className="btn" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}