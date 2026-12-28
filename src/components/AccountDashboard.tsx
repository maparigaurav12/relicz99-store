'use client';

import { MemberSignInPanel } from '@/components/MemberSignInPanel';
import { ProductCard } from '@/components/ProductCard';
import { useAuth } from '@/components/providers/AuthProvider';
import { useCart } from '@/components/providers/CartProvider';
import { useUI } from '@/components/providers/UIProvider';
import { useWishlist } from '@/components/providers/WishlistProvider';
import {
  authApi,
  authProblem,
  fullPhone,
  phoneNumber,
  showPhone,
  signOutUser,
} from '@/lib/auth-client';
import { useReferralCode } from '@/hooks/useReferralCode';
import { attribution, referralSyncBody, rememberOwnReferral } from '@/lib/attribution';
import { initials, money, priceOf } from '@/lib/format';
import { loadList, save } from '@/lib/storage';
import { storeConfig } from '@/lib/store-config';
import { waLink } from '@/lib/whatsapp';
import type { CatalogProduct } from '@/lib/types/product';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

type MemberState = 'loading' | 'out' | 'in';
type WalletData = {
  balanceInr?: number;
  pendingInr?: number;
  entries?: { amount_inr: number; description?: string; entry_type?: string; status?: string; created_at?: string; expires_at?: string }[];
};

type ProfileData = {
  full_name?: string;
  email?: string;
  phone?: string;
  default_pincode?: string;
  birthday?: string;
  referral_code?: string;
  referred_by_uid?: string;
  has_referrer?: boolean;
  wallet?: WalletData;
};

const TABS = ['orders', 'wallet', 'profile', 'saved'] as const;
function setAccountDataset(state: MemberState | 'off') {
  document.documentElement.dataset.account = state;
}

function dayLabel(at: string) {
  const d = new Date(at);
  return Number.isNaN(+d) ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function AccountDashboard() {
  const { user, signedIn, loading: authLoading, config } = useAuth();
  const cart = useCart();
  const wishlist = useWishlist();
  const ui = useUI();

  const [memberState, setMemberState] = useState<MemberState>('loading');
  const [memberHidden, setMemberHidden] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [showLoadAgain, setShowLoadAgain] = useState(false);
  const [profile, setProfile] = useState<ProfileData>({});
  const [tab, setTab] = useState<(typeof TABS)[number]>('orders');
  const [ordersHtml, setOrdersHtml] = useState<React.ReactNode>(null);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [profileSay, setProfileSay] = useState('');
  const [savedSay, setSavedSay] = useState('');
  const [localError, setLocalError] = useState('');
  const [referralLink, setReferralLink] = useState('');
  const [referStatus, setReferStatus] = useState('');
  const [cameFrom, setCameFrom] = useState('');

  const authOn = Boolean(config?.enabled);

  useEffect(() => {
    document.querySelectorAll('[data-auth-intro]').forEach((el) => {
      const on = el.getAttribute('data-auth-intro') === 'on';
      (el as HTMLElement).hidden = on ? !authOn : authOn;
    });
    document.querySelectorAll('[data-auth-word]').forEach((el) => {
      const wantOn = el.getAttribute('data-auth-word') === 'on';
      (el as HTMLElement).hidden = wantOn !== authOn;
    });
  }, [authOn]);

  useEffect(() => {
    if (authLoading) return;
    if (!authOn) {
      setMemberHidden(true);
      setAccountDataset('off');
      return;
    }
    setMemberHidden(false);
  }, [authLoading, authOn]);

  useEffect(() => {
    setCameFrom(attribution().referral);
  }, [memberState]);

  const applyWallet = useCallback((wallet?: WalletData) => {
    if (!wallet || typeof wallet !== 'object') {
      return {
        sum: '',
        pending: '',
        note: 'No store credit yet. Here’s how you’ll earn it:',
        live: false,
        entries: [] as WalletData['entries'],
      };
    }
    const balance = money(Math.round((Number(wallet.balanceInr) || 0) * 100) / 100);
    const pending =
      Number(wallet.pendingInr) > 0 ? money(Math.round((Number(wallet.pendingInr) || 0) * 100) / 100) + ' pending' : '';
    const list = Array.isArray(wallet.entries) ? wallet.entries : [];
    return {
      sum: balance,
      pending,
      note: list.length
        ? 'Store credit in rupees, with no points or tiers.'
        : 'No store credit yet. Here’s how you’ll earn it:',
      live: true,
      entries: list,
    };
  }, []);

  const walletView = useMemo(() => applyWallet(profile.wallet), [applyWallet, profile.wallet]);

  const syncMember = useCallback(async () => {
    if (!signedIn || !user) {
      setProfile({});
      setMemberState('out');
      setAccountDataset('out');
      return;
    }
    setMemberState('loading');
    setAccountDataset('loading');
    setLoadError('');
    setShowLoadAgain(false);
    try {
      const data = await authApi('/api/me/sync', { method: 'POST', body: referralSyncBody() });
      const p = (data.profile || data) as ProfileData;
      setProfile({ ...p, wallet: data.wallet ?? p.wallet });
      if (p.referral_code) {
        rememberOwnReferral(p.referral_code);
        setReferralLink('https://relicz99.com/?ref=' + encodeURIComponent(p.referral_code));
      }
      setCameFrom(attribution().referral);
      setMemberState('in');
      setAccountDataset('in');
    } catch (e) {
      setLoadError(authProblem(e as { code?: string; message?: string }));
      setShowLoadAgain(true);
      setMemberState('loading');
    }
  }, [signedIn, user]);

  useEffect(() => {
    if (authLoading || !authOn) return;
    if (!signedIn) {
      setMemberState('out');
      setAccountDataset('out');
      return;
    }
    void syncMember();
  }, [authLoading, authOn, signedIn, syncMember]);

  useEffect(() => {
    const hash = location.hash.slice(1).toLowerCase();
    const want = TABS.includes(hash as (typeof TABS)[number]) ? (hash as (typeof TABS)[number]) : '';
    if (memberState === 'in') {
      setTab(want || 'orders');
    }
  }, [memberState]);

  const loadOrders = useCallback(async () => {
    if (memberState !== 'in') return;
    setOrdersLoading(true);
    try {
      const data = await authApi('/api/me/orders');
      const list = (data.orders || []) as {
        order_number?: string;
        order_status?: string;
        placed_at?: string;
        total_amount?: number;
        coupon_code?: string;
        discount_amount?: number;
        items?: { slug?: string; product_name?: string; size?: string; quantity?: number; line_total?: number }[];
      }[];
      if (!list.length) {
        setOrdersHtml(
          <div className="hub-empty">
            <p className="hub-empty-title">No orders yet</p>
            <p>When you order on WhatsApp and we confirm it, it shows up here with its status.</p>
            <Link className="btn" href="/jerseys/">
              Browse jerseys
            </Link>
          </div>,
        );
      } else {
        setOrdersHtml(
          <ul className="orders">
            {list.map((o) => (
              <li className="order-card" key={o.order_number}>
                <div className="order-top">
                  <div>
                    <p className="order-label">Order</p>
                    <h4>{o.order_number}</h4>
                    {o.placed_at ? <p className="order-date">{dayLabel(o.placed_at)}</p> : null}
                  </div>
                  {o.order_status ? (
                    <span
                      className={
                        'order-status' +
                        (o.order_status === 'DELIVERED' ? ' is-done' : /CANCEL|RETURN|REFUND|FAIL/.test(o.order_status) ? ' is-off' : '')
                      }
                    >
                      {o.order_status.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}
                    </span>
                  ) : null}
                </div>
                {o.coupon_code || o.discount_amount || o.total_amount != null ? (
                  <div className="order-foot">
                    {o.coupon_code || (o.discount_amount && o.discount_amount > 0) ? (
                      <p className="order-coupon">
                        {o.coupon_code ? (
                          <>
                            Coupon <strong>{o.coupon_code}</strong>
                          </>
                        ) : (
                          'Coupon discount'
                        )}
                        {o.discount_amount && o.discount_amount > 0 ? (
                          <>
                            {o.coupon_code ? ' · ' : ' '}−{money(o.discount_amount)}
                          </>
                        ) : null}
                      </p>
                    ) : null}
                    {o.total_amount != null ? (
                      <p className="order-total">
                        <span>Total</span> <strong>{money(o.total_amount)}</strong>
                      </p>
                    ) : null}
                  </div>
                ) : null}
                <div className="order-do">
                  <a
                    className="link"
                    target="_blank"
                    rel="noopener"
                    href={waLink(storeConfig.whatsappNumber, 'Hi! I need help with my order ' + o.order_number + '.')}
                  >
                    Need help on WhatsApp
                  </a>
                </div>
              </li>
            ))}
          </ul>,
        );
      }
    } catch (e) {
      setOrdersHtml(
        <div className="hub-empty is-error">
          <p className="hub-empty-title">Your orders couldn’t load</p>
          <p className="error" role="alert">
            {authProblem(e as { code?: string; message?: string })}
          </p>
          <button type="button" className="btn btn-line" onClick={() => void loadOrders()}>
            Try again
          </button>
        </div>,
      );
    } finally {
      setOrdersLoading(false);
    }
  }, [memberState]);

  useEffect(() => {
    if (memberState === 'in' && tab === 'orders') void loadOrders();
  }, [memberState, tab, loadOrders]);

  const displayName = profile.full_name || user?.displayName || '';
  const hello = displayName ? 'Hi, ' + displayName.split(/\s+/)[0] : 'Your account';
  const signedInAs = profile.email || user?.email || fullPhone(user?.phoneNumber || '');
  const avatar = initials(displayName || (profile.email || user?.email || 'R').split('@')[0] || 'R');

  const liveBag = cart.bagLinesWithProduct().filter((x) => !x.gone);
  const bagCount = liveBag.reduce((n, x) => n + x.line.quantity, 0);
  const bagTotal = liveBag.reduce((sum, x) => sum + priceOf(x.product, x.line.size) * x.line.quantity, 0);

  const enquiries = useMemo(() => {
    return loadList('enquiries').filter(
      (e): e is { at: number; items: { id: number; size: string; quantity: number }[] } =>
        Boolean(e && typeof e === 'object' && 'at' in e && Array.isArray((e as { items?: unknown }).items)),
    );
  }, [cart.lines]);

  const savedProducts = useMemo(() => {
    return wishlist.ids
      .map((id) => cart.productById(id))
      .filter((p): p is CatalogProduct => Boolean(p));
  }, [wishlist.ids, cart]);

  const showForget =
    savedProducts.length > 0 || liveBag.length > 0 || enquiries.length > 0;

  const saveProfile = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const typedPhone = String(fd.get('phone') || '').trim();
    const body = {
      full_name: String(fd.get('full_name') || '').trim(),
      phone: typedPhone ? phoneNumber(typedPhone) : '',
      default_pincode: String(fd.get('default_pincode') || '').trim(),
      birthday: String(fd.get('birthday') || ''),
    };
    const errs: Record<string, string> = {};
    if (typedPhone && !body.phone) errs.phone = 'Enter a 10-digit mobile number, or start with + and the country code.';
    if (body.default_pincode && !/^[1-9]\d{5}$/.test(body.default_pincode)) errs.default_pincode = 'Enter a 6-digit PIN code.';
    setProfileErrors(errs);
    if (Object.keys(errs).length) return;
    setProfileSay('');
    setSavedSay('');
    try {
      const data = await authApi('/api/me/profile', { method: 'PATCH', body });
      const p = (data.profile || data) as ProfileData;
      setProfile({ ...p, wallet: data.wallet ?? p.wallet ?? profile.wallet });
      setSavedSay('Saved.');
    } catch (err) {
      setProfileSay(authProblem(err as { code?: string; message?: string; fields?: Record<string, string> }));
    }
  };

  return (
    <>
      <section className="member" data-member data-auth-pending={memberHidden ? undefined : ''} aria-label="Your account" hidden={memberHidden}>
        <div className="member-wait" data-member-state="loading" hidden={memberState !== 'loading'}>
          <div className="hub-skeleton" aria-hidden="true">
            <span className="sk sk-avatar" />
            <span className="sk sk-line sk-w40" />
            <span className="sk sk-line sk-w60" />
            <span className="sk sk-block" />
          </div>
          <p className="hub-loading-words" role="status" data-load-words hidden={showLoadAgain}>
            Checking whether you’re signed in…
          </p>
          <p className="error" role="alert" data-say="load">
            {loadError}
          </p>
          <button type="button" className="btn btn-line" data-load-again hidden={!showLoadAgain} onClick={() => location.reload()}>
            Try again
          </button>
          <noscript>
            <p>Turn on JavaScript to sign in.</p>
          </noscript>
        </div>

        <div data-member-state="out" hidden={memberState !== 'out'}>
          <MemberSignInPanel
            idPrefix="in"
            titleTag="h2"
            kicker="Relicz99 members"
            title="Sign in to your account"
            lead="One account for your orders, store credit and delivery details. New here? Signing in creates your account."
            extraWhy={
              <>
                <ul className="hub-benefits">
                  <li>
                    <strong>Order history</strong>
                    <span>Every order you’ve placed with us, with its status, sizes and total.</span>
                  </li>
                  <li>
                    <strong>Store credit wallet</strong>
                    <span>See your rupee balance, pending credit and every reward you’ve earned.</span>
                  </li>
                  <li>
                    <strong>Saved delivery PIN and birthday</strong>
                    <span>Keep your details ready for your next WhatsApp order.</span>
                  </li>
                  <li>
                    <strong>Member-only coupons</strong>
                    <span>Offers for members, ready to use when you order.</span>
                  </li>
                </ul>
                <p className="signin-next" data-next-note hidden>
                  We’ll take you back to the jersey so you can write your review.
                </p>
              </>
            }
            onSignedIn={() => void syncMember()}
          />
        </div>

        <div className="account hub" data-member-state="in" hidden={memberState !== 'in'}>
          <div className="account-top hub-head">
            <span className="hub-avatar" data-initials aria-hidden="true">
              {avatar}
            </span>
            <div className="hub-who">
              <p className="hub-kicker">Member</p>
              <h2 className="big" tabIndex={-1} data-hello>
                {hello}
              </h2>
              <p className="hub-as">
                Signed in as <strong data-signed-in-as>{signedInAs}</strong>
              </p>
              <p className="hub-pills">
                <span className="hub-pill" data-pill-credit hidden={!walletView.live || !walletView.sum}>
                  {walletView.sum} store credit
                </span>
                <span className="hub-pill" data-pill-orders hidden>
                  {/* filled when orders load */}
                </span>
              </p>
            </div>
            <button type="button" className="hub-signout" data-sign-out onClick={() => signOutUser()}>
              Sign out
            </button>
          </div>
          <nav className="hub-tabs" aria-label="Account sections">
            {TABS.map((id) => (
              <a
                key={id}
                href={'#' + id}
                data-tab={id}
                aria-current={tab === id ? 'page' : undefined}
                onClick={(e) => {
                  if (memberState === 'in') {
                    e.preventDefault();
                    setTab(id);
                    history.replaceState(null, '', '#' + id);
                  }
                }}
              >
                {id === 'orders' ? 'Orders' : id === 'wallet' ? 'Wallet' : id === 'profile' ? 'Profile' : 'Saved'}
              </a>
            ))}
          </nav>
          <div className="hub-panel" data-panel="orders" id="orders" hidden={memberState === 'in' && tab !== 'orders'}>
            <div className="hub-panel-head">
              <h3>My orders</h3>
              <p>Orders linked to your account, newest first.</p>
            </div>
            <div data-my-orders>
              {ordersLoading ? (
                <div className="hub-empty is-loading" role="status">
                  <p>Loading your orders…</p>
                </div>
              ) : (
                ordersHtml
              )}
            </div>
          </div>
          <div className="hub-panel" data-panel="profile" id="profile" hidden={memberState === 'in' && tab !== 'profile'}>
            <div className="hub-panel-head">
              <h3>My profile</h3>
              <p>Used to fill in your WhatsApp orders faster.</p>
            </div>
            <form data-profile noValidate onSubmit={saveProfile}>
              <div className="profile-grid">
                <div className="field">
                  <label htmlFor="me-name">Full name</label>
                  <input
                    id="me-name"
                    name="full_name"
                    defaultValue={profile.full_name || ''}
                    aria-describedby="me-name-error"
                    type="text"
                    autoComplete="name"
                    maxLength={100}
                  />
                  <p className="error" id="me-name-error" data-error="full_name" role="alert">
                    {profileErrors.full_name}
                  </p>
                </div>
                <div className="field">
                  <label htmlFor="me-phone">Mobile number</label>
                  <div className="with-prefix">
                    <span data-prefix>+91</span>
                    <input
                      id="me-phone"
                      name="phone"
                      key={profile.phone || 'phone'}
                      defaultValue={profile.phone ? showPhone(profile.phone) : ''}
                      aria-describedby="me-phone-error"
                      type="tel"
                      autoComplete="tel"
                      maxLength={20}
                    />
                  </div>
                  <p className="error" id="me-phone-error" data-error="phone" role="alert">
                    {profileErrors.phone}
                  </p>
                </div>
                <div className="field">
                  <label htmlFor="me-pincode">Delivery PIN code</label>
                  <input
                    id="me-pincode"
                    name="default_pincode"
                    defaultValue={profile.default_pincode || ''}
                    aria-describedby="me-pincode-error"
                    type="text"
                    inputMode="numeric"
                    autoComplete="postal-code"
                    maxLength={6}
                    pattern="[1-9][0-9]{5}"
                  />
                  <p className="error" id="me-pincode-error" data-error="default_pincode" role="alert">
                    {profileErrors.default_pincode}
                  </p>
                </div>
                <div className="field">
                  <label htmlFor="me-birthday">
                    Birthday <span>optional</span>
                  </label>
                  <input
                    id="me-birthday"
                    name="birthday"
                    defaultValue={profile.birthday || ''}
                    aria-describedby="me-birthday-error"
                    type="date"
                    autoComplete="bday"
                  />
                  <p className="error" id="me-birthday-error" data-error="birthday" role="alert" />
                </div>
              </div>
              <p className="error" role="alert" data-say="profile">
                {profileSay}
              </p>
              <div className="save-row">
                <button className="btn btn-gold">Save details</button>
                <p role="status" data-say="saved">
                  {savedSay}
                </p>
              </div>
            </form>
          </div>
        </div>
      </section>

      <section className="wallet hub-panel" data-panel="wallet" id="wallet" aria-labelledby="wallet-title" hidden={memberState === 'in' && tab !== 'wallet'}>
        <div className={'wallet-now' + (walletView.live ? ' is-live' : '')}>
          <h2 id="wallet-title">Relicz99 wallet</h2>
          <p className="wallet-sum" data-wallet-sum>
            {memberState === 'in' ? walletView.sum || '₹0' : ''}
          </p>
          <p className="wallet-pending" data-wallet-pending hidden={!walletView.pending}>
            {walletView.pending}
          </p>
          <p data-wallet-note>
            {walletView.live ? (
              walletView.note
            ) : (
              <>
                <strong>Opening soon.</strong> Store credit in rupees, with no points or tiers. You can’t earn or spend it
                yet.
              </>
            )}
          </p>
          <ul className="wallet-entries" data-wallet-entries hidden={!walletView.entries?.length}>
            {(walletView.entries || []).map((e, idx) => {
              const amount = Number(e.amount_inr) || 0;
              const minus = amount < 0;
              const state = e.status || '';
              const entryType = e.entry_type || '';
              const kindLabel =
                {
                  referral: 'Referral reward',
                  photo_review: 'Photo review reward',
                  birthday: 'Birthday reward',
                  campaign: 'Campaign reward',
                  redemption: 'Used on an order',
                  expiry: 'Expired',
                }[entryType] || '';
              const stateLabel =
                { PENDING: 'Pending', ACTIVE: 'Available', REDEEMED: 'Used', EXPIRED: 'Expired', CANCELLED: 'Cancelled' }[
                  state
                ] || state;
              const created = e.created_at ? dayLabel(e.created_at) : '';
              const meta = [kindLabel, created].filter(Boolean).join(' · ');
              const expires =
                e.expires_at && (state === 'ACTIVE' || state === 'PENDING') ? ' · Expires ' + dayLabel(e.expires_at) : '';
              return (
                <li
                  key={idx}
                  className={'ledger-row' + (state === 'EXPIRED' || state === 'CANCELLED' ? ' is-off' : '')}
                >
                  <div className="ledger-what">
                    <strong>{e.description || kindLabel || 'Store credit'}</strong>
                    <span className="ledger-meta">
                      {meta}
                      {expires}
                    </span>
                  </div>
                  {state ? (
                    <span
                      className={
                        'wallet-state' +
                        (state === 'ACTIVE' ? ' is-live' : state === 'PENDING' ? ' is-pending' : '')
                      }
                    >
                      {stateLabel}
                    </span>
                  ) : null}
                  <strong className={'ledger-amount' + (minus ? ' is-minus' : '')}>
                    {minus ? '−' : '+'}
                    {money(Math.abs(amount))}
                  </strong>
                </li>
              );
            })}
          </ul>
        </div>
        <ul className="rewards">
          <li>
            <strong>₹75</strong>
            <div>
              <h3>A friend’s first order</h3>
              <p>Added once their first order is placed and confirmed.</p>
            </div>
          </li>
          <li>
            <strong>₹50</strong>
            <div>
              <h3>A review with a photo</h3>
              <p>For a jersey you bought from us, once we’ve checked it.</p>
            </div>
          </li>
          <li>
            <strong>₹100</strong>
            <div>
              <h3>Your birthday</h3>
              <p>Once a year.</p>
            </div>
          </li>
          <li>
            <strong>Varies</strong>
            <div>
              <h3>Special campaigns</h3>
              <p>The amount is shown with each one.</p>
            </div>
          </li>
        </ul>
        <p className="wallet-terms">Every reward will show its expiry date and the smallest order you can use it on.</p>
      </section>

      <section className="refer hub-panel" data-panel="wallet" aria-labelledby="refer-title" hidden={memberState === 'in' && tab !== 'wallet'}>
        <h2 className="big" id="refer-title">
          Bring a friend
        </h2>
        <div className="refer-share" data-refer-share hidden={!referralLink}>
          <p className="hub-kicker">Refer &amp; earn</p>
          <h3 className="refer-share-title">Share your link, earn store credit</h3>
          <p className="refer-share-lead">
            Share your link with a friend. Your friend gets <strong>₹50 store credit</strong> and you get{' '}
            <strong>₹75 store credit</strong> once their first order is placed and confirmed. One time for each friend you
            refer.
          </p>
          <div className="refer-link">
            <label className="sr" htmlFor="refer-link">
              Your referral link
            </label>
            <input
              id="refer-link"
              className="refer-link-field"
              type="text"
              readOnly
              value={referralLink}
              data-refer-link
              spellCheck={false}
            />
            <button
              type="button"
              className="btn btn-gold refer-copy"
              data-refer-copy
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(referralLink);
                  setReferStatus('Referral link copied.');
                } catch {
                  setReferStatus('Couldn’t copy. Select the link and copy it yourself.');
                }
              }}
            >
              <span data-label>Copy link</span>
            </button>
          </div>
          <div className="refer-share-foot">
            <p className="refer-code">
              Your code <strong data-refer-code>{profile.referral_code}</strong>
            </p>
            <a
              className="btn refer-wa"
              data-refer-wa
              target="_blank"
              rel="noopener"
              href={
                'https://wa.me/?text=' +
                encodeURIComponent(
                  'Join me on Relicz99 for Player Version jerseys. Sign up with my referral link and get ₹50 store credit on your first order: ' +
                    referralLink,
                )
              }
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20.5 11.8a8.5 8.5 0 0 1-12.6 7.4L3 20.5l1.3-4.7a8.5 8.5 0 1 1 16.2-4Z" />
                <path
                  className="fill"
                  d="M8.7 8.2c.2-.5.4-.5.7-.5h.5c.2 0 .3.1.4.4l.7 1.6c.1.2.1.4-.1.6l-.5.6c-.2.2-.2.4 0 .6.5.9 1.2 1.6 2.1 2.1.2.1.4.1.6-.1l.7-.8c.2-.2.4-.2.6-.1l1.5.7c.3.1.4.2.4.4 0 .3-.2 1.1-.7 1.5-.5.5-1.2.7-2 .5-1.1-.2-2.4-.9-3.6-2.1-1.3-1.2-2.1-2.6-2.3-3.7-.2-.8 0-1.5.5-2Z"
                />
              </svg>
              Share on WhatsApp
            </a>
          </div>
          <p className="refer-status" role="status" data-refer-status>
            {referStatus}
          </p>
        </div>
        <div className="refer-cols">
          <p className="refer-sum">
            <strong>₹50</strong> store credit for your friend
          </p>
          <p className="refer-sum">
            <strong>₹75</strong> store credit for you, once their first order is confirmed
          </p>
        </div>
        <div className="refer-how">
          <ol>
            <li>
              <h3>Share your link</h3>
              <p>
                You’ll get a code and link of your own when{' '}
                <span data-auth-word="on" hidden={!authOn}>
                  rewards
                </span>
                <span data-auth-word="off" hidden={authOn}>
                  accounts
                </span>{' '}
                open.
              </p>
            </li>
            <li>
              <h3>They sign in and order</h3>
              <p>Your friend signs in with Google from your link, then places their first order.</p>
            </li>
            <li>
              <h3>It’s confirmed</h3>
              <p>Once their first order is placed and confirmed, ₹50 goes to them and ₹75 to you.</p>
            </li>
          </ol>
          <p>For new customers’ first orders only. Your own code won’t work on your own order.</p>
          <p className="came-from" data-came-from hidden={!cameFrom}>
            You came here with referral code <strong>{cameFrom}</strong>
            . We’ll include it in your WhatsApp order.
          </p>
        </div>
      </section>

      <section className="mine hub-panel" data-panel="saved" id="saved" aria-labelledby="mine-title" hidden={memberState === 'in' && tab !== 'saved'}>
        <h2 className="big" id="mine-title" tabIndex={-1}>
          Saved on this device
        </h2>
        <p className="drawer-error" role="status" data-local-error>
          {localError}
        </p>
        <div className="mine-cols">
          <div>
            <h3>Your bag</h3>
            <div data-my-bag>
              {liveBag.length ? (
                <>
                  <p className="mine-big">
                    {bagCount} {bagCount === 1 ? 'jersey' : 'jerseys'}
                  </p>
                  <p>{money(bagTotal)} before any codes.</p>
                  <button type="button" className="btn btn-gold" data-open="cart" onClick={() => ui.openModal('cart')}>
                    View bag
                  </button>
                </>
              ) : (
                <>
                  <p>Your bag is empty.</p>
                  <Link className="link" href="/jerseys/">
                    Shop jerseys
                  </Link>
                </>
              )}
            </div>
          </div>
          <div>
            <h3>Orders opened in WhatsApp</h3>
            <div data-my-enquiries>
              {enquiries.length ? (
                <p className="fine">These are orders you opened in WhatsApp from this browser.</p>
              ) : (
                <p>No orders opened yet. When you press Order now, a copy appears here.</p>
              )}
            </div>
          </div>
        </div>
        <h3>Saved jerseys</h3>
        <div data-my-saved>
          {savedProducts.length ? (
            <div className="grid four">
              {savedProducts.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          ) : (
            <div className="hub-empty">
              <p className="hub-empty-title">Nothing saved yet</p>
              <p>Press the heart on a jersey to keep it here.</p>
              <Link className="btn" href="/jerseys/">
                Browse jerseys
              </Link>
            </div>
          )}
        </div>
        <p className="mine-end">
          <button
            type="button"
            className="link"
            data-forget-all
            hidden={!showForget}
            onClick={() => {
              save('bag', []);
              save('wishlist', []);
              save('enquiries', []);
              save('codes', []);
              location.reload();
            }}
          >
            Delete everything saved in this browser
          </button>
        </p>
        <noscript>
          <p>Turn on JavaScript to see your bag and saved jerseys.</p>
        </noscript>
      </section>
    </>
  );
}