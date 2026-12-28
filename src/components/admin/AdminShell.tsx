'use client';

import { MemberSignInPanel } from '@/components/MemberSignInPanel';
import { useAuth } from '@/components/providers/AuthProvider';
import { authApi, authProblem, signOutUser } from '@/lib/auth-client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';

export type AdminSession = {
  email: string;
  role: string;
  write_configured?: boolean;
  missing_write_env?: string[];
};

type AdminState = 'loading' | 'out' | 'denied' | 'error' | 'in';

const NAV = [
  { href: '/admin/', label: 'Matchday Campaigns', match: /^\/admin\/?$/ },
  { href: '/admin/orders/', label: 'Orders', match: /^\/admin\/orders/ },
  { href: '/admin/users/', label: 'Users & Creators', match: /^\/admin\/users/ },
  { href: '/admin/coupons/', label: 'Coupons', match: /^\/admin\/coupons/ },
] as const;

export function AdminShell({
  children,
  title,
  probeUrl = '/api/admin/matchday',
}: {
  children: (ctx: { session: AdminSession; reload: () => Promise<void> }) => ReactNode;
  title: string;
  probeUrl?: string;
}) {
  const pathname = usePathname();
  const { user, signedIn, loading: authLoading } = useAuth();
  const [state, setState] = useState<AdminState>('loading');
  const [session, setSession] = useState<AdminSession | null>(null);
  const [loadError, setLoadError] = useState('');
  const [navOpen, setNavOpen] = useState(false);
  const [sessionEmail, setSessionEmail] = useState('');

  const setNav = (open: boolean) => {
    setNavOpen(open);
    document.documentElement.classList.toggle('adm-nav-open', open);
  };

  const load = useCallback(async () => {
    setState('loading');
    setLoadError('');
    try {
      const payload = (await authApi(probeUrl)) as {
        user?: { email?: string; role?: string };
        write_configured?: boolean;
        missing_write_env?: string[];
      };
      const s: AdminSession = {
        email: payload.user?.email || user?.email || '',
        role: payload.user?.role || 'admin',
        write_configured: payload.write_configured,
        missing_write_env: payload.missing_write_env,
      };
      setSession(s);
      setSessionEmail(s.email);
      setState('in');
    } catch (e) {
      const err = e as { status?: number; message?: string };
      if (err.status === 403) {
        setSessionEmail(user?.email || 'this account');
        setState('denied');
      } else if (err.status === 401) {
        setState('out');
      } else {
        setLoadError(authProblem(err));
        setState('error');
      }
    }
  }, [probeUrl, user?.email]);

  useEffect(() => {
    if (authLoading) return;
    if (!signedIn) {
      setState('out');
      return;
    }
    void load();
  }, [authLoading, signedIn, load]);

  const writeBanner =
    session?.write_configured === false
      ? 'Saving is switched off until these environment variables are added to the Vercel project: ' +
        (session.missing_write_env || []).join(', ') +
        '.'
      : '';

  return (
    <div className="adm-app" data-admin>
      <aside className="adm-side" id="adm-side" data-admin-side>
        <div className="adm-side-brand">
          <Link className="brand" href="/admin/" aria-label="Relicz99 admin">
            RELICZ<span>99</span>
          </Link>
          <p>Admin</p>
        </div>
        <nav className="adm-nav" aria-label="Admin">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={item.match.test(pathname || '') ? 'page' : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="adm-side-foot">
          <p className="adm-as" data-admin-session hidden={state !== 'in' && state !== 'denied'}>
            Signed in as <strong data-admin-as>{sessionEmail}</strong>
          </p>
          <button
            type="button"
            className="hub-signout"
            data-sign-out
            data-admin-session
            hidden={state !== 'in' && state !== 'denied'}
            onClick={() => signOutUser()}
          >
            Sign out
          </button>
          <Link className="adm-shop" href="/">
            View shop
          </Link>
        </div>
      </aside>
      <div className="adm-frame">
        <header className="adm-bar">
          <button
            type="button"
            className="icon"
            data-admin-nav
            aria-controls="adm-side"
            aria-expanded={navOpen}
            aria-label="Open admin menu"
            onClick={() => setNav(!navOpen)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 8h18M3 16h18" />
            </svg>
          </button>
          <Link className="brand" href="/admin/">
            RELICZ<span>99</span>
          </Link>
          <span>Admin</span>
        </header>
        <main id="main">
          <div className="adm">
            <div className="adm-wait" data-admin-state="loading" hidden={state !== 'loading'}>
              <p role="status">Checking your access…</p>
            </div>
            <div data-admin-state="out" hidden={state !== 'out'}>
              <MemberSignInPanel
                idPrefix="adm"
                titleTag="h1"
                kicker="Relicz99 admin"
                title="Sign in to admin"
                lead="Sign in with an admin account to continue."
                className="signin hub-signin adm-signin"
                onSignedIn={() => void load()}
              />
            </div>
            <section className="adm-denied" data-admin-state="denied" hidden={state !== 'denied'}>
              <p className="hub-kicker">Relicz99 admin</p>
              <h1 className="big" tabIndex={-1}>
                Admin access required
              </h1>
              <p>
                You’re signed in as <strong>{sessionEmail}</strong>, but this account isn’t an admin.
              </p>
            </section>
            <section className="adm-error" data-admin-state="error" hidden={state !== 'error'}>
              <h1 className="big">The admin console couldn’t load</h1>
              <p className="error" role="alert">
                {loadError}
              </p>
              <button type="button" className="btn btn-line" onClick={() => void load()}>
                Try again
              </button>
            </section>
            <section className="adm-console" data-admin-state="in" hidden={state !== 'in'} aria-labelledby="adm-title">
              <header className="adm-head">
                <div>
                  <h1 className="big" id="adm-title" tabIndex={-1}>
                    {title}
                  </h1>
                </div>
              </header>
              {writeBanner ? (
                <p className="adm-banner" role="alert">
                  {writeBanner}
                </p>
              ) : null}
              {session ? children({ session, reload: load }) : null}
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}

export function istLabel(iso?: string) {
  const t = Date.parse(iso || '');
  if (Number.isNaN(t)) return '—';
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(t)) + ' IST'
  );
}