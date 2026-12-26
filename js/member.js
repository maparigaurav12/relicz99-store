// Account page with sign-in on: signing in, My profile and My orders. What's saved in this browser stays in account.js.
import { esc, money, waLink } from './shared.js';
import { $, $$, root, catalog, setError } from './ui.js';
import { addToBag, renderBag } from './cart.js';
import { api, busy, cameFromLink, finishLink, fullPhone, linkEmail, onUser, phoneNumber, problem, sendCode, sendLink, showPhone, signOut, withGoogle } from './auth.js';

const box = $('[data-member]'), profile = $('[data-profile]'), emailForm = $('[data-email-form]'), phoneForm = $('[data-phone-form]'), codeForm = $('[data-code-form]');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const asked = new URLSearchParams(location.search).get('next') || '', next = /^jerseys\/[a-z0-9-]+\/$/.test(asked) ? asked : ''; // only ever back to one of our jersey pages
const askedBack = new URLSearchParams(location.search).get('back') || '', back = /^(?:[a-z0-9-]+\/)*$/.test(askedBack) && !askedBack.startsWith('account/') ? askedBack : ''; // the page a shopper came from to sign in, such as the bag
let wantsFocus = false;

function show(state) {
  $$('[data-member-state]', box).forEach(el => { el.hidden = el.dataset.memberState !== state; });
  if (wantsFocus && state !== 'loading') { $('[data-member-state="' + state + '"] h2', box).focus(); wantsFocus = false; }
}
const say = (key, text) => { $('[data-say="' + key + '"]', box).textContent = text; };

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
const clean = () => history.replaceState(null, '', location.pathname + (next ? '?next=' + encodeURIComponent(next) : '')); // the used link leaves the address bar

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
function showWallet(wallet) {
  if (!walletBox) return;
  const entries = $('[data-wallet-entries]', walletBox), note = $('[data-wallet-note]', walletBox);
  if (!wallet || typeof wallet !== 'object') { $('[data-wallet-sum]', walletBox).textContent = '₹0'; note.innerHTML = soonNote; entries.hidden = true; entries.innerHTML = ''; return; }
  const rupees = n => money(Math.round((Number(n) || 0) * 100) / 100);
  $('[data-wallet-sum]', walletBox).textContent = rupees(wallet.balanceInr);
  note.textContent = (Number(wallet.pendingInr) > 0 ? rupees(wallet.pendingInr) + ' more is pending. ' : '') + 'Store credit in rupees, with no points or tiers.';
  const list = Array.isArray(wallet.entries) ? wallet.entries.slice(0, 10) : [];
  entries.innerHTML = list.map(e => '<li><span>' + esc(e.description || KIND[e.entry_type] || 'Store credit') + '</span> <strong>' + (Number(e.amount_inr) < 0 ? '−' : '+') + rupees(Math.abs(Number(e.amount_inr) || 0)) + '</strong>' + (e.status ? ' <span class="wallet-state">' + esc(STATE[e.status] || e.status) + '</span>' : '') + (day(e.expires_at) && e.status === 'ACTIVE' ? ' <span class="fine">Expires ' + esc(day(e.expires_at)) + '</span>' : '') + '</li>').join('');
  entries.hidden = !list.length;
}

/* My profile */
const FIELDS = ['full_name', 'phone', 'default_pincode', 'birthday'];
let saved = {};
function fill(p) {
  saved = p;
  $('[data-hello]').textContent = p.full_name ? 'Hi, ' + p.full_name.split(/\s+/)[0] : 'Your account';
  for (const k of FIELDS) { profile.elements[k].value = k === 'phone' ? showPhone(p.phone || '') : p[k] || ''; setError(profile, k, ''); }
  showWallet(p.wallet);
  prefix(profile);
}
profile.addEventListener('input', e => { setError(profile, e.target.name, ''); say('profile', ''); say('saved', ''); });
profile.addEventListener('submit', e => {
  e.preventDefault();
  const typed = profile.elements.phone.value.trim(), body = { full_name: profile.elements.full_name.value.trim(), phone: typed && phoneNumber(typed), default_pincode: profile.elements.default_pincode.value.trim(), birthday: profile.elements.birthday.value };
  if (typed && !body.phone) { setError(profile, 'phone', 'Enter a 10-digit mobile number, or start with + and the country code.'); return profile.elements.phone.focus(); }
  const mine = turn;
  busy($('button', profile), 'Saving…', async () => {
    say('profile', '');
    say('saved', '');
    try {
      const { profile: p, wallet } = await api('/api/me/profile', { method: 'PATCH', body });
      if (mine !== turn) return;
      fill({ ...p, wallet });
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
  orders.innerHTML = '<p role="status">Loading your orders…</p>';
  try {
    const [{ orders: list }, data] = await Promise.all([api('/api/me/orders'), catalog().catch(() => null)]);
    if (mine !== turn) return;
    const chat = data?.store.whatsappNumber || new URL($('.top-actions a[target]').href).pathname.slice(1);
    listed = list.map(o => ({ ...o, again: o.items.map(i => { const p = data?.products.find(x => x.path === 'jerseys/' + i.slug + '/'); return p && !p.soldOut && !p.soldOutSizes?.includes(i.size) && (p.sizes || data.store.sizes).includes(i.size) ? { id: p.id, size: i.size, quantity: i.quantity } : null; }).filter(Boolean) }));
    orders.innerHTML = listed.length ? '<ul class="orders">' + listed.map((o, i) => '<li><div class="order-top"><h4>' + esc(o.order_number) + '</h4>' + (o.order_status ? '<span class="order-status' + (o.order_status === 'DELIVERED' ? ' is-done' : /CANCEL|RETURN|REFUND|FAIL/.test(o.order_status) ? ' is-off' : '') + '">' + esc(words(o.order_status)) + '</span>' : '') + (day(o.placed_at) ? '<p>' + esc(day(o.placed_at)) + '</p>' : '') + '</div>' +
      '<ul class="order-items">' + o.items.map(x => { const p = data?.products.find(y => y.path === 'jerseys/' + x.slug + '/'), name = esc(p?.name || x.product_name); return '<li>' + (p ? '<a href="' + root + p.path + '">' + name + '</a>' : name) + (x.size ? ', size ' + esc(x.size) : '') + (x.quantity > 1 ? ' × ' + esc(x.quantity) : '') + '</li>'; }).join('') + '</ul>' +
      (o.total_amount !== undefined ? '<p class="order-total"><span>Total</span> <strong>' + (o.currency === 'INR' ? money(o.total_amount) : esc(o.currency + ' ' + o.total_amount)) + '</strong></p>' : '') +
      '<div class="order-do">' + (o.again.length ? '<button type="button" class="link" data-order-again="' + i + '">Order again<span class="sr">, ' + esc(o.order_number) + '</span></button>' : '') + '<a class="link" target="_blank" rel="noopener" href="' + esc(waLink(chat, 'Hi! I need help with my order ' + o.order_number + '.')) + '">Get help on WhatsApp<span class="sr"> with ' + esc(o.order_number) + '</span></a></div><p class="error" role="alert" data-again-note></p></li>').join('') + '</ul>'
      : '<p>No orders here yet. An order shows up once we’ve confirmed it and added it to your account.</p><a class="link" href="' + root + 'jerseys/">Shop jerseys</a>';
  } catch (err) {
    if (mine === turn) orders.innerHTML = '<p class="error" role="alert">Your orders couldn’t load. ' + esc(problem(err)) + '</p><button type="button" class="link" data-orders-retry>Try again</button>';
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
  if (!user) {
    fill({ full_name: '', phone: '', email: '', default_pincode: '', birthday: '' });
    orders.innerHTML = '';
    listed = [];
    return show('out');
  }
  clearInterval(wait);
  show('loading');
  say('load', '');
  $('[data-load-again]').hidden = true;
  $('[data-load-words]').hidden = false;
  try {
    const { profile: p, wallet } = await api('/api/me/sync', { method: 'POST', body: {} });
    if (mine !== turn) return;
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
