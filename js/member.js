// Account page with sign-in on: signing in, My profile and My orders. What's saved in this browser stays in account.js.
import { esc, money, waLink, initials } from './shared.js';
import { $, $$, root, catalog, setError, photoHTML, save } from './ui.js';
import { addToBag, renderBag } from './cart.js';
import { attribution, forget } from './attribution.js';
import { api, busy, cameFromLink, finishLink, fullPhone, linkEmail, onUser, phoneNumber, problem, sendCode, sendLink, showPhone, signOut, withGoogle } from './auth.js';

const box = $('[data-member]'), profile = $('[data-profile]'), emailForm = $('[data-email-form]'), phoneForm = $('[data-phone-form]'), codeForm = $('[data-code-form]');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const asked = new URLSearchParams(location.search).get('next') || '', next = /^jerseys\/[a-z0-9-]+\/$/.test(asked) ? asked : ''; // only ever back to one of our jersey pages
const askedBack = new URLSearchParams(location.search).get('back') || '', back = /^(?:[a-z0-9-]+\/)*$/.test(askedBack) && !askedBack.startsWith('account/') ? askedBack : ''; // the page a shopper came from to sign in, such as the bag
let wantsFocus = false;

function show(state) {
  $$('[data-member-state]', box).forEach(el => { el.hidden = el.dataset.memberState !== state; });
  document.documentElement.dataset.account = state;
  if (state === 'in' || state === 'out') applyHash(Boolean(hashTab())); // a deep link such as #orders brings its section into view
  if (wantsFocus && state !== 'loading') { $('[data-member-state="' + state + '"] h2', box).focus({ preventScroll: true }); wantsFocus = false; }
}
const say = (key, text) => { $('[data-say="' + key + '"]', box).textContent = text; };

/* Sections: /account/#orders, #wallet, #profile and #saved. Signed in, they switch tabs; signed out, #wallet and #saved scroll to those sections. */
const TABS = ['orders', 'wallet', 'profile', 'saved'];
const hashTab = () => { const h = location.hash.slice(1).toLowerCase(); return TABS.includes(h) ? h : ''; };
let tab = 'orders';
function applyHash(scroll = true) {
  const state = document.documentElement.dataset.account, want = hashTab();
  if (state === 'in') {
    tab = want || 'orders';
    $$('[data-panel]').forEach(el => { el.hidden = el.dataset.panel !== tab; });
    $$('[data-tab]').forEach(a => { if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (scroll && want) bringTabs();
  } else {
    $$('[data-panel]').forEach(el => { el.hidden = false; });
    if (scroll && want && state !== 'loading') document.getElementById(want)?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }
}
// Deep links: once the hub is shown, bring the tabs (and the chosen section under them) into view, after the browser's own jump to the hash.
function bringTabs() { const go = () => $('.hub-tabs')?.scrollIntoView({ block: 'start', behavior: 'instant' }); go(); requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 120); }
addEventListener('hashchange', () => applyHash(true));
$$('[data-tab]').forEach(a => a.addEventListener('click', e => { // same hash again still brings the tabs back into view
  if (location.hash === a.getAttribute('href')) { e.preventDefault(); applyHash(true); }
}));

/* Signing in */
$('[data-google]').addEventListener('click', e => busy(e.currentTarget, 'Opening Google…', async () => {
  say('google', '');
  try { wantsFocus = true; await withGoogle(); } catch (err) { wantsFocus = false; say('google', problem(err)); }
}));
$$('[data-way]').forEach(b => b.addEventListener('click', () => {
  $$('[data-way]').forEach(x => x.setAttribute('aria-pressed', x === b));
  $$('[data-way-panel]').forEach(p => { p.hidden = p.dataset.wayPanel !== b.dataset.way; });
}));

let finishing = false; // true when this page was opened from an email link on a device that doesn't know the address
const emailField = emailForm.elements.email, emailButton = $('button', emailForm);
emailForm.addEventListener('input', () => setError(emailForm, 'email', ''));
emailForm.addEventListener('submit', e => {
  e.preventDefault();
  const email = emailField.value.trim();
  if (!EMAIL.test(email)) { setError(emailForm, 'email', 'Enter your email address, such as name@example.com.'); return emailField.focus(); }
  busy(emailButton, finishing ? 'Signing in…' : 'Sending…', async () => {
    try {
      if (finishing) { wantsFocus = true; await finishLink(email); clean(); return; }
      await sendLink(email, next);
      $('[data-sent-to]').textContent = email;
      $('[data-link-sent]').hidden = false;
      emailForm.hidden = true;
      $('[data-link-sent]').focus();
    } catch (err) {
      wantsFocus = false;
      if (finishing && /action-code/.test(err.code)) { finishing = false; clean(); setEmailWords(); }
      setError(emailForm, 'email', problem(err));
    }
  });
});
$('[data-link-again]').addEventListener('click', () => { $('[data-link-sent]').hidden = true; emailForm.hidden = false; emailField.focus(); });
function setEmailWords() {
  $('[data-email-help]').textContent = finishing ? 'Enter the email you asked for the link with, and you’re in.' : 'We’ll email you a link that signs you in. No password needed.';
  emailButton.textContent = finishing ? 'Finish signing in' : 'Email me a link';
}
const clean = () => history.replaceState(null, '', location.pathname + (next ? '?next=' + encodeURIComponent(next) : '') + location.hash); // the used link leaves the address bar, the section stays

let confirmCode, number, wait;
async function requestCode(button) {
  await busy(button, 'Sending…', async () => {
    try {
      confirmCode = await sendCode(number, $('[data-robot-check]'));
      $('[data-code-to]').textContent = fullPhone(number);
      phoneForm.hidden = true;
      codeForm.hidden = false;
      codeForm.reset();
      say('code', '');
      codeForm.elements.code.focus();
    } catch (err) { phoneForm.hidden ? say('code', problem(err)) : setError(phoneForm, 'phone', problem(err)); }
  });
  if (!codeForm.hidden) holdResend();
}
function holdResend(left = 30) {
  const again = $('[data-code-again]');
  clearInterval(wait);
  const tick = () => { again.disabled = left > 0; again.textContent = left > 0 ? 'Send again in ' + left + 's' : 'Send again'; if (left-- <= 0) clearInterval(wait); };
  tick();
  wait = setInterval(tick, 1000);
}
const prefix = form => { const f = form.elements.phone; $('[data-prefix]', form).hidden = f.value.trim().startsWith('+'); };
for (const form of [phoneForm, profile]) {
  form.elements.phone.addEventListener('input', () => { setError(form, 'phone', ''); prefix(form); });
  form.elements.phone.addEventListener('blur', e => { const v = phoneNumber(e.target.value); if (v) e.target.value = showPhone(v); prefix(form); });
}
phoneForm.addEventListener('submit', e => {
  e.preventDefault();
  number = phoneNumber(phoneForm.elements.phone.value);
  if (!number) { setError(phoneForm, 'phone', 'Enter a 10-digit mobile number.'); return phoneForm.elements.phone.focus(); }
  requestCode($('button', phoneForm));
});
codeForm.addEventListener('input', () => { setError(codeForm, 'code', ''); say('code', ''); });
codeForm.addEventListener('submit', e => {
  e.preventDefault();
  const code = codeForm.elements.code.value.replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) { setError(codeForm, 'code', 'Enter the 6-digit code.'); return codeForm.elements.code.focus(); }
  busy($('button.btn', codeForm), 'Checking…', async () => {
    try { wantsFocus = true; await confirmCode(code); } catch (err) { wantsFocus = false; setError(codeForm, 'code', problem(err)); codeForm.elements.code.focus(); }
  });
});
$('[data-code-again]').addEventListener('click', e => requestCode(e.currentTarget));
$('[data-code-back]').addEventListener('click', () => { clearInterval(wait); codeForm.hidden = true; phoneForm.hidden = false; phoneForm.elements.phone.focus(); });


/* Wallet: live store credit from /api/me/sync and /api/me/profile. Without a wallet in the answer, the "Opening soon" note stays. */
const walletBox = $('[data-wallet-sum]')?.closest('.wallet-now');
const soonNote = walletBox ? $('[data-wallet-note]', walletBox).innerHTML : '';
const KIND = { referral: 'Referral reward', photo_review: 'Photo review reward', birthday: 'Birthday reward', campaign: 'Campaign reward', redemption: 'Used on an order', expiry: 'Expired' };
const STATE = { PENDING: 'Pending', ACTIVE: 'Available', REDEEMED: 'Used', EXPIRED: 'Expired', CANCELLED: 'Cancelled' };
const rupees = n => money(Math.round((Number(n) || 0) * 100) / 100);
function pill(sel, text) { const el = $(sel); if (!el) return; el.textContent = text || ''; el.hidden = !text; }
function showWallet(wallet) {
  if (!walletBox) return;
  const entries = $('[data-wallet-entries]', walletBox), note = $('[data-wallet-note]', walletBox), pending = $('[data-wallet-pending]', walletBox);
  if (pending) pending.hidden = true;
  walletBox.classList.toggle('is-live', Boolean(wallet && typeof wallet === 'object'));
  if (!wallet || typeof wallet !== 'object') { $('[data-wallet-sum]', walletBox).textContent = '₹0'; note.innerHTML = soonNote; entries.hidden = true; entries.innerHTML = ''; pill('[data-pill-credit]', ''); return; }
  $('[data-wallet-sum]', walletBox).textContent = rupees(wallet.balanceInr);
  pill('[data-pill-credit]', rupees(wallet.balanceInr) + ' store credit');
  if (pending && Number(wallet.pendingInr) > 0) { pending.textContent = rupees(wallet.pendingInr) + ' pending'; pending.hidden = false; }
  const list = Array.isArray(wallet.entries) ? wallet.entries : [];
  note.textContent = list.length ? 'Store credit in rupees, with no points or tiers.' : 'No store credit yet. Here’s how you’ll earn it:';
  entries.innerHTML = list.map(e => {
    const minus = Number(e.amount_inr) < 0, state = e.status || '';
    return '<li class="ledger-row' + (state === 'EXPIRED' || state === 'CANCELLED' ? ' is-off' : '') + '"><div class="ledger-what"><strong>' + esc(e.description || KIND[e.entry_type] || 'Store credit') + '</strong>' +
      '<span class="ledger-meta">' + esc([KIND[e.entry_type], day(e.created_at)].filter(Boolean).join(' · ')) + (day(e.expires_at) && (state === 'ACTIVE' || state === 'PENDING') ? ' · Expires ' + esc(day(e.expires_at)) : '') + '</span></div>' +
      (state ? '<span class="wallet-state' + (state === 'ACTIVE' ? ' is-live' : state === 'PENDING' ? ' is-pending' : '') + '">' + esc(STATE[state] || state) + '</span>' : '') +
      '<strong class="ledger-amount' + (minus ? ' is-minus' : '') + '">' + (minus ? '−' : '+') + rupees(Math.abs(Number(e.amount_inr) || 0)) + '</strong></li>';
  }).join('');
  entries.hidden = !list.length;
}

/* Referrals: remember this shopper's own code, so opening their own link never counts as being referred. */
function rememberReferral(p) {
  if (p.referral_code) save('own-referral', p.referral_code);
  if (p.referral_code && attribution().referral === p.referral_code) forget('referral'); // their own code isn't a referral
  showReferral(p.referral_code || '');
}
const share = $('[data-refer-share]');
let referralLink = '';
function showReferral(code) {
  if (!share) return;
  referralLink = code ? 'https://relicz99.com/?ref=' + encodeURIComponent(code) : '';
  share.hidden = !code;
  const step = $('.refer-how li p');
  if (step && code) step.textContent = 'Your own referral link is just above. Share it with friends.';
  if (!code) return;
  $('[data-refer-code]', share).textContent = code;
  $('[data-refer-link]', share).value = referralLink;
  const text = 'Join me on Relicz99 for Player Version jerseys. Sign up with my referral link and get ₹50 store credit on your first order: ' + referralLink;
  $('[data-refer-wa]', share).href = 'https://wa.me/?text=' + encodeURIComponent(text);
}
async function copyLink(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const field = $('[data-refer-link]', share), was = document.activeElement;
  try {
    field.focus(); field.select(); field.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    was?.focus?.({ preventScroll: true });
    return ok;
  } catch { return false; }
}
let copiedTimer;
share && $('[data-refer-copy]', share).addEventListener('click', async e => {
  const button = e.currentTarget, label = $('[data-label]', button) || button, status = $('[data-refer-status]', share);
  if (!referralLink) return;
  const ok = await copyLink(referralLink);
  clearTimeout(copiedTimer);
  label.textContent = ok ? 'Copied' : 'Copy link';
  button.classList.toggle('is-copied', ok);
  status.textContent = ok ? 'Referral link copied.' : 'Couldn’t copy. Select the link and copy it yourself.';
  if (!ok) { const field = $('[data-refer-link]', share); field.focus(); field.select(); }
  copiedTimer = setTimeout(() => { label.textContent = 'Copy link'; button.classList.remove('is-copied'); status.textContent = ''; }, 2500);
});

/* My profile */
const FIELDS = ['full_name', 'phone', 'default_pincode', 'birthday'];
let saved = {}, who = null;
function fill(p) {
  saved = p;
  const name = p.full_name || who?.displayName || '';
  $('[data-hello]').textContent = name ? 'Hi, ' + name.split(/\s+/)[0] : 'Your account';
  const badge = $('.hub-avatar');
  if (badge) badge.textContent = initials(name || (p.email || who?.email || 'R').split('@')[0].replace(/[^\p{L}\s]/gu, ' ').trim() || 'R') || 'R9';
  for (const k of FIELDS) { profile.elements[k].value = k === 'phone' ? showPhone(p.phone || '') : p[k] || ''; setError(profile, k, ''); }
  showWallet(p.wallet);
  prefix(profile);
}
profile.addEventListener('input', e => { setError(profile, e.target.name, ''); say('profile', ''); say('saved', ''); });
profile.addEventListener('submit', e => {
  e.preventDefault();
  const typed = profile.elements.phone.value.trim(), body = { full_name: profile.elements.full_name.value.trim(), phone: typed && phoneNumber(typed), default_pincode: profile.elements.default_pincode.value.trim(), birthday: profile.elements.birthday.value };
  if (typed && !body.phone) { setError(profile, 'phone', 'Enter a 10-digit mobile number, or start with + and the country code.'); return profile.elements.phone.focus(); }
  if (body.default_pincode && !/^[1-9]\d{5}$/.test(body.default_pincode)) { setError(profile, 'default_pincode', 'Enter a 6-digit PIN code.'); return profile.elements.default_pincode.focus(); }
  const mine = turn;
  busy($('button', profile), 'Saving…', async () => {
    say('profile', '');
    say('saved', '');
    try {
      const { profile: p, wallet } = await api('/api/me/profile', { method: 'PATCH', body });
      if (mine !== turn) return;
      fill({ ...p, wallet });
      rememberReferral(p);
      say('saved', 'Saved.');
    } catch (err) {
      if (mine !== turn) return;
      const wrong = FIELDS.filter(k => err.fields?.[k]);
      wrong.forEach(k => setError(profile, k, err.fields[k]));
      wrong.length ? profile.elements[wrong[0]].focus() : say('profile', problem(err));
    }
  });
});

/* My orders */
const day = at => { const d = new Date(at); return Number.isNaN(+d) ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }); };
const words = s => { const t = s.replace(/_/g, ' ').toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };
const orders = $('[data-my-orders]');
let listed = [];
async function loadOrders(mine) {
  orders.innerHTML = '<div class="hub-empty is-loading" role="status"><p>Loading your orders…</p></div>';
  pill('[data-pill-orders]', '');
  try {
    const [{ orders: list }, data] = await Promise.all([api('/api/me/orders'), catalog().catch(() => null)]);
    if (mine !== turn) return;
    const chat = data?.store.whatsappNumber || new URL($('.top-actions a[target]').href).pathname.slice(1);
    pill('[data-pill-orders]', list.length + (list.length === 1 ? ' order' : ' orders'));
    listed = list.map(o => ({ ...o, again: o.items.map(i => { const p = data?.products.find(x => x.path === 'jerseys/' + i.slug + '/'); return p && !p.soldOut && !p.soldOutSizes?.includes(i.size) && (p.sizes || data.store.sizes).includes(i.size) ? { id: p.id, size: i.size, quantity: i.quantity } : null; }).filter(Boolean) }));
    const price = (o, n) => o.currency && o.currency !== 'INR' ? esc(o.currency + ' ' + n) : money(n);
    orders.innerHTML = listed.length ? '<ul class="orders">' + listed.map((o, i) => '<li class="order-card"><div class="order-top"><div><p class="order-label">Order</p><h4>' + esc(o.order_number) + '</h4>' + (day(o.placed_at) ? '<p class="order-date">' + esc(day(o.placed_at)) + '</p>' : '') + '</div>' +
      (o.order_status ? '<span class="order-status' + (o.order_status === 'DELIVERED' ? ' is-done' : /CANCEL|RETURN|REFUND|FAIL/.test(o.order_status) ? ' is-off' : '') + '">' + esc(words(o.order_status)) + '</span>' : '') + '</div>' +
      (o.items.length ? '<ul class="order-items">' + o.items.map(x => { const p = data?.products.find(y => y.path === 'jerseys/' + x.slug + '/'), name = esc(p?.name || x.product_name); return '<li>' + (p && (p.image || p.photo) ? '<span class="order-thumb">' + photoHTML(p, '48px') + '</span>' : '') +
        '<span class="order-item-name">' + (p ? '<a href="' + root + p.path + '">' + name + '</a>' : name) + '<span class="order-item-meta">' + [x.size ? 'Size ' + esc(x.size) : '', 'Qty ' + esc(x.quantity)].filter(Boolean).join(' · ') + '</span></span>' +
        (x.line_total !== undefined ? '<span class="order-item-price">' + price(o, x.line_total) + '</span>' : '') + '</li>'; }).join('') + '</ul>' : '') +
      '<div class="order-foot">' + (o.coupon_code || o.discount_amount > 0 ? '<p class="order-coupon">' + (o.coupon_code ? 'Coupon <strong>' + esc(o.coupon_code) + '</strong>' : 'Coupon discount') + (o.discount_amount > 0 ? (o.coupon_code ? ' · ' : ' ') + '−' + price(o, o.discount_amount) : '') + '</p>' : '') + (o.total_amount !== undefined ? '<p class="order-total"><span>Total</span> <strong>' + price(o, o.total_amount) + '</strong></p>' : '') + '</div>' +
      '<div class="order-do">' + (o.again.length ? '<button type="button" class="link" data-order-again="' + i + '">Order again<span class="sr">, ' + esc(o.order_number) + '</span></button>' : '') + '<a class="link" target="_blank" rel="noopener" href="' + esc(waLink(chat, 'Hi! I need help with my order ' + o.order_number + '.')) + '">Need help on WhatsApp<span class="sr"> with ' + esc(o.order_number) + '</span></a></div><p class="error" role="alert" data-again-note></p></li>').join('') + '</ul>'
      : '<div class="hub-empty"><p class="hub-empty-title">No orders yet</p><p>When you order on WhatsApp and we confirm it, it shows up here with its status.</p><a class="btn" href="' + root + 'jerseys/">Browse jerseys</a></div>';
  } catch (err) {
    if (mine === turn) orders.innerHTML = '<div class="hub-empty is-error"><p class="hub-empty-title">Your orders couldn’t load</p><p class="error" role="alert">' + esc(problem(err)) + '</p><button type="button" class="btn btn-line" data-orders-retry>Try again</button></div>';
  }
}
orders.addEventListener('click', e => {
  if (e.target.closest('[data-orders-retry]')) return loadOrders(turn);
  const b = e.target.closest('[data-order-again]');
  if (!b) return;
  const { again, items } = listed[b.dataset.orderAgain], full = again.map(i => addToBag(i)).find(Boolean), missing = items.length - again.length;
  $('[data-again-note]', b.closest('.orders > li')).textContent = full || (missing ? (missing === 1 ? 'One item isn’t' : missing + ' items aren’t') + ' available now, so we added the rest.' : '');
  renderBag().then(() => $('#cart').showModal());
});

/* Who's here */
const stuck = () => { $('[data-load-again]').hidden = false; $('[data-load-words]').hidden = true; };
let turn = 0; // goes up when the person changes, so a late answer for someone else is dropped
async function start(user) {
  const mine = ++turn;
  who = user;
  if (!user) {
    fill({ full_name: '', phone: '', email: '', default_pincode: '', birthday: '' });
    orders.innerHTML = '';
    listed = [];
    pill('[data-pill-orders]', '');
    showReferral('');
    return show('out');
  }
  clearInterval(wait);
  show('loading');
  say('load', '');
  $('[data-load-again]').hidden = true;
  $('[data-load-words]').hidden = false;
  try {
    const referred = attribution().referral;
    const { profile: p, wallet } = await api('/api/me/sync', { method: 'POST', body: referred ? { referred_by_code: referred } : {} });
    if (mine !== turn) return;
    rememberReferral(p);
    if (next) return location.replace(root + next + '#write-review');
    if (back) return location.replace(root + back);
    $('[data-signed-in-as]').textContent = p.email || user.email || fullPhone(user.phoneNumber || '');
    fill({ ...p, wallet });
    show('in');
    loadOrders(mine);
  } catch (err) {
    if (mine !== turn) return;
    say('load', problem(err));
    stuck();
  }
}
$('[data-load-again]').addEventListener('click', () => location.reload());
$$('[data-sign-out]').forEach(b => b.addEventListener('click', () => busy(b, 'Signing out…', async () => {
  try { wantsFocus = true; await signOut(); say('out', 'You’re signed out.'); } catch (err) { wantsFocus = false; say('profile', problem(err)); }
})));

async function begin() {
  try {
    if (await cameFromLink()) {
      const email = linkEmail();
      if (email) { try { await finishLink(email); } catch (err) { setError(emailForm, 'email', problem(err)); } clean(); } else { finishing = true; setEmailWords(); }
    }
    await onUser(user => { if (user && finishing) { finishing = false; clean(); setEmailWords(); } start(user); });
  } catch {
    say('load', 'Sign-in couldn’t load. Check your internet and refresh the page.');
    stuck();
  }
}
if (next) $('[data-next-note]').hidden = false;
begin();
