'use client';

import { MemberSignInPanel } from '@/components/MemberSignInPanel';
import { useAuth } from '@/components/providers/AuthProvider';
import { authApi, authProblem, signOutUser } from '@/lib/auth-client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

type Campaign = {
  campaign_id?: string;
  match_title?: string;
  home_team?: string;
  away_team?: string;
  competition?: string;
  status?: string;
  kickoff_at?: string;
  opens_at?: string;
  closes_at?: string;
  home_product_ids?: string[];
  away_product_ids?: string[];
  coupon_code?: string;
  discount_percentage?: number;
  slug?: string;
};

type AdminPayload = {
  user?: { email?: string; role?: string };
  campaigns?: Campaign[];
  products?: { product_id: string; name?: string; in_stock?: boolean; available_stock?: number }[];
  write_configured?: boolean;
  missing_write_env?: string[];
};

type AdminState = 'loading' | 'out' | 'denied' | 'error' | 'in';

function istLabel(iso?: string) {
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

const ADMIN_NAV = [
  { href: '/admin/', label: 'Matchday Campaigns', match: /^\/admin\/?$/ },
  { href: '/admin/orders/', label: 'Orders', match: /^\/admin\/orders/ },
  { href: '/admin/users/', label: 'Users & Creators', match: /^\/admin\/users/ },
  { href: '/admin/coupons/', label: 'Coupons', match: /^\/admin\/coupons/ },
] as const;

export function AdminConsole() {
  const pathname = usePathname();
  const { user, signedIn, loading: authLoading } = useAuth();
  const [state, setState] = useState<AdminState>('loading');
  const [data, setData] = useState<AdminPayload | null>(null);
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [navOpen, setNavOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sessionEmail, setSessionEmail] = useState('');

  const setNav = (open: boolean) => {
    setNavOpen(open);
    document.documentElement.classList.toggle('adm-nav-open', open);
  };

  const load = useCallback(async () => {
    setState('loading');
    setLoadError('');
    try {
      const payload = (await authApi('/api/admin/matchday')) as AdminPayload;
      setData(payload);
      setSessionEmail(payload.user?.email || user?.email || '');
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

  const counts = useMemo(() => {
    const all = data?.campaigns || [];
    const tally = (s: string) => (s === 'ALL' ? all.length : all.filter((c) => c.status === s).length);
    return {
      ALL: tally('ALL'),
      ACTIVE: tally('ACTIVE'),
      UPCOMING: tally('UPCOMING'),
      CLOSED: tally('CLOSED'),
      CANCELLED: tally('CANCELLED'),
    };
  }, [data?.campaigns]);

  const filtered = useMemo(() => {
    const all = data?.campaigns || [];
    const q = query.trim().toLowerCase();
    return all.filter(
      (c) =>
        (filter === 'ALL' || c.status === filter) &&
        (!q ||
          [c.match_title, c.home_team, c.away_team, c.competition, c.coupon_code, c.campaign_id, c.slug].some((v) =>
            String(v || '')
              .toLowerCase()
              .includes(q),
          )),
    );
  }, [data?.campaigns, filter, query]);

  const productName = (id: string) => data?.products?.find((p) => p.product_id === id)?.name || id;

  const writeBanner =
    data?.write_configured === false
      ? 'Saving is switched off until these environment variables are added to the Vercel project: ' +
        (data.missing_write_env || []).join(', ') +
        '. You can still view campaigns.'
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
          {ADMIN_NAV.map((item) => (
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
              <noscript>
                <p>Turn on JavaScript to use the admin console.</p>
              </noscript>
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
                You’re signed in as <strong data-denied-as>{sessionEmail}</strong>, but this account isn’t an admin. Ask
                the store owner if you need access.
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

            <section className="adm-error" data-admin-state="error" hidden={state !== 'error'}>
              <h1 className="big">The admin console couldn’t load</h1>
              <p className="error" role="alert" data-load-error>
                {loadError}
              </p>
              <button type="button" className="btn btn-line" data-admin-retry onClick={() => void load()}>
                Try again
              </button>
            </section>

            <section className="adm-console" data-admin-state="in" hidden={state !== 'in'} aria-labelledby="adm-title">
              <header className="adm-head">
                <div>
                  <h1 className="big" id="adm-title" tabIndex={-1}>
                    Matchday Campaigns
                  </h1>
                </div>
                <div className="adm-head-do">
                  <button type="button" className="btn btn-gold" data-new-campaign onClick={() => setDrawerOpen(true)}>
                    + New Campaign
                  </button>
                </div>
              </header>
              <p className="adm-banner" role="alert" data-write-banner hidden={!writeBanner}>
                {writeBanner}
              </p>
              <p className="adm-flash" role="status" data-flash hidden />
              <div className="adm-tools">
                <label className="adm-search">
                  Search
                  <input
                    type="search"
                    data-admin-search
                    placeholder="Match, team, competition or coupon"
                    autoComplete="off"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <div className="adm-filters" role="group" aria-label="Filter by status" data-admin-filters>
                  {(['ALL', 'ACTIVE', 'UPCOMING', 'CLOSED', 'CANCELLED'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      data-status-filter={s}
                      aria-pressed={filter === s}
                      onClick={() => setFilter(s)}
                    >
                      {s === 'ALL' ? 'All' : s.charAt(0) + s.slice(1).toLowerCase()}{' '}
                      <span data-count={s}>({counts[s]})</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="adm-list" data-admin-list aria-live="polite">
                {!filtered.length ? (
                  <p className="adm-empty">
                    {(data?.campaigns || []).length
                      ? 'No campaigns match this filter.'
                      : 'No Matchday campaigns yet. Create the first one with “+ New Campaign”.'}
                  </p>
                ) : (
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th scope="col">Match</th>
                        <th scope="col">Status</th>
                        <th scope="col">Kickoff (IST)</th>
                        <th scope="col">Offer window (IST)</th>
                        <th scope="col">Home jerseys</th>
                        <th scope="col">Away jerseys</th>
                        <th scope="col">Coupon</th>
                        <th scope="col">
                          <span className="sr">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((c) => (
                        <tr key={c.campaign_id} data-campaign-row={c.campaign_id}>
                          <td data-label="Match">
                            <strong className="adm-match">{c.match_title}</strong>
                            <span className="adm-sub">
                              {c.competition || ''}
                              {c.competition ? ' · ' : ''}
                              {c.campaign_id}
                            </span>
                          </td>
                          <td data-label="Status">
                            <span className={'adm-badge adm-' + String(c.status || '').toLowerCase()}>{c.status}</span>
                          </td>
                          <td data-label="Kickoff (IST)">{istLabel(c.kickoff_at)}</td>
                          <td data-label="Offer window (IST)">
                            <span className="adm-sub">Opens</span> {istLabel(c.opens_at)}
                            <br />
                            <span className="adm-sub">Closes</span> {istLabel(c.closes_at)}
                          </td>
                          <td data-label="Home jerseys">
                            <span className="adm-sub">{c.home_team}</span>
                            <JerseyList ids={c.home_product_ids} productName={productName} products={data?.products} />
                          </td>
                          <td data-label="Away jerseys">
                            <span className="adm-sub">{c.away_team}</span>
                            <JerseyList ids={c.away_product_ids} productName={productName} products={data?.products} />
                          </td>
                          <td data-label="Coupon">
                            {c.coupon_code ? (
                              <>
                                <span className="adm-code">{c.coupon_code}</span>{' '}
                                <span className="adm-sub">{c.discount_percentage}% off</span>
                              </>
                            ) : (
                              <span className="adm-none">No coupon</span>
                            )}
                          </td>
                          <td className="adm-actions">
                            <button type="button" className="btn btn-line" data-edit={c.campaign_id}>
                              View / Edit
                              <span className="sr"> {c.match_title}</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>

            <dialog className="adm-drawer" data-admin-drawer aria-labelledby="adm-drawer-title" open={drawerOpen}>
              <form data-campaign-form noValidate onSubmit={(e) => e.preventDefault()}>
                <div className="drawer-head">
                  <h2 id="adm-drawer-title" data-drawer-title>
                    New campaign
                  </h2>
                  <button type="button" className="icon" data-close aria-label="Close campaign" onClick={() => setDrawerOpen(false)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="m5 5 14 14M19 5 5 19" />
                    </svg>
                  </button>
                </div>
                <div className="adm-form-body">
                  <p className="adm-banner" role="alert" data-form-error hidden />
                  <fieldset className="adm-fs">
                    <legend>Match</legend>
                    <div className="adm-grid">
                      <div className="field adm-wide">
                        <label htmlFor="adm-title-in">Match title</label>
                        <input id="adm-title-in" name="match_title" maxLength={120} required />
                        <p className="error" data-error="match_title" role="alert" />
                      </div>
                      <div className="field">
                        <label htmlFor="adm-slug">
                          Slug <span data-slug-note>auto-generated from the title</span>
                        </label>
                        <input id="adm-slug" name="slug" maxLength={120} readOnly />
                        <p className="error" data-error="slug" role="alert" />
                      </div>
                      <div className="field">
                        <label htmlFor="adm-cid">
                          Campaign id <span>optional</span>
                        </label>
                        <input id="adm-cid" name="campaign_id" maxLength={80} readOnly />
                        <p className="error" data-error="campaign_id" role="alert" />
                      </div>
                      <div className="field">
                        <label htmlFor="adm-home">Home team</label>
                        <input id="adm-home" name="home_team" maxLength={80} required />
                        <p className="error" data-error="home_team" role="alert" />
                      </div>
                      <div className="field">
                        <label htmlFor="adm-away">Away team</label>
                        <input id="adm-away" name="away_team" maxLength={80} required />
                        <p className="error" data-error="away_team" role="alert" />
                      </div>
                      <div className="field adm-wide">
                        <label htmlFor="adm-comp">Competition</label>
                        <input id="adm-comp" name="competition" maxLength={80} list="adm-comps" />
                        <datalist id="adm-comps">
                          <option value="Premier League" />
                          <option value="La Liga" />
                          <option value="Serie A" />
                          <option value="Bundesliga" />
                          <option value="Ligue 1" />
                        </datalist>
                      </div>
                    </div>
                  </fieldset>
                  <fieldset className="adm-fs">
                    <legend>
                      Schedule <span>India time (IST)</span>
                    </legend>
                    <div className="adm-grid">
                      <div className="field">
                        <label htmlFor="adm-kick">Kickoff (IST)</label>
                        <input id="adm-kick" name="kickoff_at" type="datetime-local" required />
                        <p className="error" data-error="kickoff_at" role="alert" />
                      </div>
                      <div className="adm-default">
                        <button type="button" className="btn btn-line" data-default-window>
                          Default window (−5d / +1d IST)
                        </button>
                      </div>
                      <div className="field">
                        <label htmlFor="adm-opens">Opens at (IST)</label>
                        <input id="adm-opens" name="opens_at" type="datetime-local" required />
                        <p className="error" data-error="opens_at" role="alert" />
                      </div>
                      <div className="field">
                        <label htmlFor="adm-closes">Closes at (IST)</label>
                        <input id="adm-closes" name="closes_at" type="datetime-local" required />
                        <p className="error" data-error="closes_at" role="alert" />
                      </div>
                    </div>
                    <label className="adm-check adm-cancel" data-cancel-row hidden>
                      <input type="checkbox" name="is_cancelled" />{' '}
                      <span>Cancelled: hide this campaign and switch off its offer</span>
                    </label>
                  </fieldset>
                  <fieldset className="adm-fs">
                    <legend>Jerseys</legend>
                    <p className="adm-help">Pick the jerseys for each side. Stock counts are live from EXEQRA.</p>
                    <p className="error" data-error="products" role="alert" />
                    <div className="adm-pickers">
                      <div className="adm-picker" data-picker="home">
                        <h3>
                          Home side <span data-pick-count="home" />
                        </h3>
                        <input
                          type="search"
                          data-pick-search="home"
                          placeholder="Search jerseys or teams"
                          aria-label="Search home side jerseys"
                          autoComplete="off"
                        />
                        <ul className="adm-products" data-pick-list="home" />
                      </div>
                      <div className="adm-picker" data-picker="away">
                        <h3>
                          Away side <span data-pick-count="away" />
                        </h3>
                        <input
                          type="search"
                          data-pick-search="away"
                          placeholder="Search jerseys or teams"
                          aria-label="Search away side jerseys"
                          autoComplete="off"
                        />
                        <ul className="adm-products" data-pick-list="away" />
                      </div>
                    </div>
                  </fieldset>
                  <fieldset className="adm-fs">
                    <legend>Coupon</legend>
                    <div className="adm-modes" role="radiogroup" aria-label="Coupon">
                      <label className="adm-check">
                        <input type="radio" name="coupon_mode" value="new" defaultChecked /> <span>Create new Matchday coupon</span>
                      </label>
                      <label className="adm-check">
                        <input type="radio" name="coupon_mode" value="existing" /> <span>Link existing coupon</span>
                      </label>
                    </div>
                    <div className="adm-grid" data-coupon-new>
                      <div className="field">
                        <label htmlFor="adm-code">Coupon code</label>
                        <input id="adm-code" name="coupon_code" maxLength={24} autoCapitalize="characters" spellCheck={false} />
                        <p className="error" data-error="coupon_code" role="alert" />
                      </div>
                      <div className="field">
                        <label htmlFor="adm-pct">Discount %</label>
                        <input id="adm-pct" name="discount_value" type="number" min={1} max={100} step={1} defaultValue={15} />
                        <p className="error" data-error="discount_value" role="alert" />
                      </div>
                      <div className="field adm-wide">
                        <label htmlFor="adm-desc">
                          Description <span>optional</span>
                        </label>
                        <input
                          id="adm-desc"
                          name="coupon_description"
                          maxLength={240}
                          placeholder="15% off eligible Matchday jerseys"
                        />
                      </div>
                      <p className="adm-help adm-wide">The coupon runs for the campaign window and covers the jerseys picked above.</p>
                    </div>
                    <div className="field" data-coupon-existing hidden>
                      <label htmlFor="adm-coupon-pick">Existing coupon</label>
                      <select id="adm-coupon-pick" name="coupon_id" />
                      <p className="error" data-error="coupon" role="alert" />
                    </div>
                  </fieldset>
                </div>
                <div className="adm-form-foot">
                  <button type="button" className="btn btn-line" data-drawer-close onClick={() => setDrawerOpen(false)}>
                    Cancel
                  </button>
                  <button className="btn btn-gold" data-save>
                    <span data-label>Save campaign</span>
                  </button>
                </div>
              </form>
            </dialog>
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

function JerseyList({
  ids,
  productName,
  products,
}: {
  ids?: string[];
  productName: (id: string) => string;
  products?: AdminPayload['products'];
}) {
  if (!ids?.length) return <span className="adm-none">None linked</span>;
  return (
    <ul className="adm-jerseys">
      {ids.map((id) => {
        const p = products?.find((x) => x.product_id === id);
        return (
          <li key={id}>
            {productName(id)}
            {p ? (
              <span className={'adm-stock' + (p.in_stock ? '' : ' is-out')}>
                {p.in_stock ? p.available_stock + ' in stock' : 'Out of stock'}
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}