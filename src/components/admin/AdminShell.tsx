'use client';

import { MemberSignInPanel } from '@/components/MemberSignInPanel';
import { useAuth } from '@/components/providers/AuthProvider';
import { authApi, authProblem, signOutUser } from '@/lib/auth-client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type AdminSession = {
  email: string;
  role: string;
  write_configured?: boolean;
  missing_write_env?: string[];
};

type AdminState = 'loading' | 'out' | 'denied' | 'error' | 'in';

type AdminContextValue = {
  session: AdminSession;
  reload: () => Promise<void>;
};

const AdminContext = createContext<AdminContextValue | null>(null);

const NAV = [
  { href: '/admin/', label: 'Dashboard', match: /^\/admin\/?$/ },
  { href: '/admin/orders/', label: 'Orders', match: /^\/admin\/orders/ },
  { href: '/admin/users/', label: 'Users & Creators', match: /^\/admin\/users/ },
  { href: '/admin/coupons/', label: 'Coupons', match: /^\/admin\/coupons/ },
  { href: '/admin/matchday/', label: 'Matchday Campaigns', match: /^\/admin\/matchday/ },
] as const;

const TITLES: { match: RegExp; title: string }[] = [
  { match: /^\/admin\/?$/, title: 'Dashboard' },
  { match: /^\/admin\/orders/, title: 'Orders' },
  { match: /^\/admin\/users/, title: 'Users & Creators' },
  { match: /^\/admin\/coupons/, title: 'Coupons' },
  { match: /^\/admin\/matchday/, title: 'Matchday Campaigns' },
];

export function useAdminSession() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('Admin session is not ready.');
  return ctx;
}

export function AdminPageHead({
  title,
  children,
}: {
  title?: string;
  children?: ReactNode;
}) {
  const pathname = usePathname() || '';
  const heading = title || TITLES.find((t) => t.match.test(pathname))?.title || 'Admin';
  return (
    <header className="adm-head">
      <div>
        <p className="hub-kicker">Relicz99 admin</p>
        <h1 className="big" id="adm-title" tabIndex={-1}>
          {heading}
        </h1>
      </div>
      {children ? <div className="adm-head-do">{children}</div> : null}
    </header>
  );
}

export function AdminAccessWait() {
  return (
    <div className="adm-wait" data-admin-state="loading">
      <span className="adm-spinner" aria-hidden="true" />
      <p role="status">Checking your access…</p>
      <noscript>
        <p>Turn on JavaScript to use the admin console.</p>
      </noscript>
    </div>
  );
}

export function AdminTableSkeleton({
  columns,
  rows = 6,
  labels,
}: {
  columns: number;
  rows?: number;
  labels?: string[];
}) {
  return (
    <div className="adm-list" aria-busy="true" aria-live="polite">
      <p className="sr" role="status">
        Loading table…
      </p>
      <table className="adm-table adm-table-skel">
        <thead>
          <tr>
            {Array.from({ length: columns }, (_, i) => (
              <th key={i} scope="col">
                {labels?.[i] || <span className="adm-skel adm-skel-th" />}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, r) => (
            <tr key={r}>
              {Array.from({ length: columns }, (_, c) => (
                <td key={c}>
                  <span className={'adm-skel' + (c === 0 ? ' adm-skel-wide' : '')} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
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
      const payload = (await authApi('/api/admin/session')) as {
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
  }, [user?.email]);

  useEffect(() => {
    if (authLoading) return;
    if (!signedIn) {
      setState('out');
      return;
    }
    void load();
  }, [authLoading, signedIn, load]);

  useEffect(() => {
    setNav(false);
  }, [pathname]);

  const writeBanner =
    session?.write_configured === false
      ? 'Saving is switched off until these environment variables are added to the Vercel project: ' +
        (session.missing_write_env || []).join(', ') +
        '.'
      : '';

  const ctx = useMemo(
    () => (session ? { session, reload: load } : null),
    [session, load],
  );

  const checking = authLoading || state === 'loading';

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
            {checking ? <AdminAccessWait /> : null}
            <div data-admin-state="out" hidden={checking || state !== 'out'}>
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
            <section className="adm-denied" data-admin-state="denied" hidden={checking || state !== 'denied'}>
              <p className="hub-kicker">Relicz99 admin</p>
              <h1 className="big" tabIndex={-1}>
                Admin access required
              </h1>
              <p>
                You’re signed in as <strong>{sessionEmail}</strong>, but this account isn’t an admin. Ask the store
                owner if you need access.
              </p>
              <div className="ctas">
                <Link className="btn" href="/">
                  Back to the shop
                </Link>
                <button type="button" className="btn btn-line" data-sign-out onClick={() => signOutUser()}>
                  Sign out
                </button>
              </div>
            </section>
            <section className="adm-error" data-admin-state="error" hidden={checking || state !== 'error'}>
              <h1 className="big">The admin console couldn’t load</h1>
              <p className="error" role="alert">
                {loadError}
              </p>
              <button type="button" className="btn btn-line" onClick={() => void load()}>
                Try again
              </button>
            </section>
            {state === 'in' && ctx ? (
              <AdminContext.Provider value={ctx}>
                <section className="adm-console" data-admin-state="in" aria-labelledby="adm-title">
                  {writeBanner ? (
                    <p className="adm-banner" role="alert">
                      {writeBanner}
                    </p>
                  ) : null}
                  {children}
                </section>
              </AdminContext.Provider>
            ) : null}
          </div>
        </main>
      </div>
      <button
        type="button"
        className="adm-scrim"
        data-admin-nav-close
        hidden={!navOpen}
        aria-label="Close admin menu"
        onClick={() => setNav(false)}
      />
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
