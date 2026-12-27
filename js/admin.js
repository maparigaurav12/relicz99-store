// /admin: Matchday Campaigns console. Signed out shows the sign-in screen; signed in without Users.role "admin" sees
// "Admin access required"; admins get the campaign list and the create / view / edit form.
// Every read and write goes through /api/admin/matchday, which checks the Firebase token and role on the server.
import { esc } from './shared.js';
import { $, $$, root } from './ui.js';
import { api, authEnabled, busy, cameFromLink, finishLink, linkEmail, onUser, phoneNumber, problem, sendCode, sendLink, signOut, withGoogle, ApiError } from './auth.js';

const box = $('[data-admin]');
const session = on => $$('[data-admin-session]', box).forEach(el => { el.hidden = !on; });
const state = name => {
  $$('[data-admin-state]', box).forEach(el => { el.hidden = el.dataset.adminState !== name; });
  session(name === 'in' || name === 'denied' || name === 'error');
};
const say = (k, msg) => { const el = $('[data-say="' + k + '"]', box); if (el) el.textContent = msg || ''; };
const setNav = open => {
  document.documentElement.classList.toggle('adm-nav-open', open);
  $('[data-admin-nav]', box)?.setAttribute('aria-expanded', String(open));
  const scrim = $('[data-admin-nav-close]', box);
  if (scrim) scrim.hidden = !open;
};

/* ---------- India time ---------- */
const IST = 330 * 60000;
const pad = n => String(n).padStart(2, '0');
// UTC ISO -> "YYYY-MM-DDTHH:MM" in IST, for datetime-local inputs.
const toLocalInput = iso => { const t = Date.parse(iso); if (Number.isNaN(t)) return ''; const d = new Date(t + IST); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); };
// datetime-local value (IST) -> UTC ISO.
const fromLocalInput = v => { const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(v || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - IST).toISOString() : ''; };
const istLabel = iso => { const t = Date.parse(iso); return Number.isNaN(t) ? '—' : new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(t)) + ' IST'; };
const istDay = t => new Date(t + IST).toISOString().slice(0, 10);
const slugify = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/* ---------- Data ---------- */
let data = null, filter = 'ALL', query = '';
const productById = id => (data?.products || []).find(p => p.product_id === id);
const productName = id => productById(id)?.name || id;

async function load() {
  state('loading');
  try {
    data = await api('/api/admin/matchday');
  } catch (e) {
    if (e instanceof ApiError && e.status === 403) { $$('[data-denied-as], [data-admin-as]', box).forEach(el => { el.textContent = currentEmail || 'this account'; }); state('denied'); return; }
    if (e instanceof ApiError && e.status === 401) { state('out'); return; }
    $('[data-load-error]', box).textContent = problem(e);
    state('error');
    return;
  }
  $$('[data-admin-as]', box).forEach(el => { el.textContent = data.user?.email || currentEmail || 'admin'; });
  const banner = $('[data-write-banner]', box);
  banner.hidden = data.write_configured !== false;
  if (!banner.hidden) banner.textContent = 'Saving is switched off until these environment variables are added to the Vercel project: ' + (data.missing_write_env || []).join(', ') + '. You can still view campaigns.';
  renderList();
  state('in');
}

/* ---------- Listing ---------- */
const badge = s => '<span class="adm-badge adm-' + esc(String(s).toLowerCase()) + '">' + esc(s) + '</span>';
function jerseys(ids) {
  if (!ids?.length) return '<span class="adm-none">None linked</span>';
  return '<ul class="adm-jerseys">' + ids.map(id => { const p = productById(id); return '<li>' + esc(productName(id)) + (p ? ' <span class="adm-stock' + (p.in_stock ? '' : ' is-out') + '">' + (p.in_stock ? esc(p.available_stock) + ' in stock' : 'Out of stock') + '</span>' : '') + '</li>'; }).join('') + '</ul>';
}
function renderList() {
  const all = data.campaigns || [];
  for (const s of ['ALL', 'ACTIVE', 'UPCOMING', 'CLOSED', 'CANCELLED']) { const el = $('[data-count="' + s + '"]', box); if (el) el.textContent = '(' + (s === 'ALL' ? all.length : all.filter(c => c.status === s).length) + ')'; }
  const q = query.trim().toLowerCase();
  const list = all.filter(c => (filter === 'ALL' || c.status === filter) && (!q || [c.match_title, c.home_team, c.away_team, c.competition, c.coupon_code, c.campaign_id, c.slug].some(v => String(v || '').toLowerCase().includes(q))));
  const out = $('[data-admin-list]', box);
  if (!list.length) { out.innerHTML = '<p class="adm-empty">' + (all.length ? 'No campaigns match this filter.' : 'No Matchday campaigns yet. Create the first one with “+ New Campaign”.') + '</p>'; return; }
  out.innerHTML = '<table class="adm-table"><thead><tr><th scope="col">Match</th><th scope="col">Status</th><th scope="col">Kickoff (IST)</th><th scope="col">Offer window (IST)</th><th scope="col">Home jerseys</th><th scope="col">Away jerseys</th><th scope="col">Coupon</th><th scope="col"><span class="sr">Actions</span></th></tr></thead><tbody>' +
    list.map(c => '<tr data-campaign-row="' + esc(c.campaign_id) + '"><td data-label="Match"><strong class="adm-match">' + esc(c.match_title) + '</strong><span class="adm-sub">' + esc(c.competition || '') + (c.competition ? ' · ' : '') + esc(c.campaign_id) + '</span></td>' +
      '<td data-label="Status">' + badge(c.status) + '</td>' +
      '<td data-label="Kickoff (IST)">' + esc(istLabel(c.kickoff_at)) + '</td>' +
      '<td data-label="Offer window (IST)"><span class="adm-sub">Opens</span> ' + esc(istLabel(c.opens_at)) + '<br><span class="adm-sub">Closes</span> ' + esc(istLabel(c.closes_at)) + '</td>' +
      '<td data-label="Home jerseys"><span class="adm-sub">' + esc(c.home_team) + '</span>' + jerseys(c.home_product_ids) + '</td>' +
      '<td data-label="Away jerseys"><span class="adm-sub">' + esc(c.away_team) + '</span>' + jerseys(c.away_product_ids) + '</td>' +
      '<td data-label="Coupon">' + (c.coupon_code ? '<span class="adm-code">' + esc(c.coupon_code) + '</span> <span class="adm-sub">' + esc(c.discount_percentage) + '% off</span>' : '<span class="adm-none">No coupon</span>') + '</td>' +
      '<td class="adm-actions"><button type="button" class="btn btn-line" data-edit="' + esc(c.campaign_id) + '">View / Edit<span class="sr"> ' + esc(c.match_title) + '</span></button></td></tr>').join('') + '</tbody></table>';
}

/* ---------- Drawer form ---------- */
const drawer = $('[data-admin-drawer]', box), form = $('[data-campaign-form]', box);
let editing = null; // campaign being edited, or null for a new one
const picks = { home: new Set(), away: new Set() };

function setError(name, msg) { const el = $('[data-error="' + name + '"]', form); if (el) el.textContent = msg || ''; const input = form.elements[name]; if (input && input.setAttribute) msg ? input.setAttribute('aria-invalid', 'true') : input.removeAttribute('aria-invalid'); }
const clearErrors = () => { $$('[data-error]', form).forEach(e => { e.textContent = ''; }); $$('[aria-invalid]', form).forEach(e => e.removeAttribute('aria-invalid')); const b = $('[data-form-error]', form); b.hidden = true; b.textContent = ''; };
function formError(msg) { const b = $('[data-form-error]', form); b.textContent = msg; b.hidden = !msg; if (msg) b.scrollIntoView({ block: 'nearest' }); }

function renderPicker(side) {
  const q = ($('[data-pick-search="' + side + '"]', form).value || '').trim().toLowerCase();
  const team = (form.elements[side + '_team'].value || '').trim().toLowerCase();
  const chosen = picks[side], other = picks[side === 'home' ? 'away' : 'home'];
  const list = (data.products || []).filter(p => !q || [p.name, p.team, p.product_id, p.sport].some(v => String(v || '').toLowerCase().includes(q)));
  // Chosen jerseys first, then jerseys of this side's team, then the rest.
  const last = team.split(' ').pop();
  const rank = p => chosen.has(p.product_id) ? 0 : last && String(p.team || '').toLowerCase().includes(last) ? 1 : 2;
  list.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  $('[data-pick-list="' + side + '"]', form).innerHTML = list.map(p => '<li><label class="adm-product' + (chosen.has(p.product_id) ? ' is-on' : '') + '">' +
    '<input type="checkbox" data-pick="' + side + '" value="' + esc(p.product_id) + '"' + (chosen.has(p.product_id) ? ' checked' : '') + (other.has(p.product_id) ? ' disabled' : '') + '>' +
    (p.image ? '<img src="' + esc(p.image) + '" alt="" loading="lazy" width="36" height="40">' : '<span class="adm-thumb" aria-hidden="true"></span>') +
    '<span class="adm-product-text"><span>' + esc(p.name) + '</span><span class="adm-sub">' + esc(p.product_id) + (p.team ? ' · ' + esc(p.team) : '') + '</span></span>' +
    '<span class="adm-stock' + (p.in_stock ? '' : ' is-out') + '">' + (p.in_stock ? esc(p.available_stock) + ' in stock' : 'Out of stock') + '</span></label></li>').join('') || '<li class="adm-none">No jerseys match.</li>';
  $('[data-pick-count="' + side + '"]', form).textContent = chosen.size ? '(' + chosen.size + ' linked)' : '';
}

function couponMode() {
  const mode = form.elements.coupon_mode.value;
  $('[data-coupon-new]', form).hidden = mode !== 'new';
  $('[data-coupon-existing]', form).hidden = mode !== 'existing';
}
function fillCouponSelect(selected) {
  const sel = form.elements.coupon_id;
  sel.innerHTML = '<option value="">Choose a coupon</option>' + (data.coupons || []).map(c => '<option value="' + esc(c.coupon_id || c.code) + '"' + ((c.coupon_id || c.code) === selected ? ' selected' : '') + '>' + esc(c.code) + ' · ' + esc(c.discount_value) + (/PERCENT/i.test(c.discount_type) ? '%' : ' ₹') + ' · ' + esc(c.coupon_type || 'GENERAL') + (c.is_active ? '' : ' (switched off)') + '</option>').join('');
}

function openDrawer(campaign) {
  editing = campaign || null;
  form.reset();
  clearErrors();
  picks.home = new Set(campaign?.home_product_ids || []);
  picks.away = new Set(campaign?.away_product_ids || []);
  $('[data-drawer-title]', drawer).textContent = campaign ? campaign.match_title : 'New campaign';
  const f = form.elements;
  f.match_title.value = campaign?.match_title || '';
  f.slug.value = campaign?.slug || '';
  f.campaign_id.value = campaign?.campaign_id || '';
  f.home_team.value = campaign?.home_team || '';
  f.away_team.value = campaign?.away_team || '';
  f.competition.value = campaign?.competition || '';
  f.kickoff_at.value = toLocalInput(campaign?.kickoff_at);
  f.opens_at.value = toLocalInput(campaign?.opens_at);
  f.closes_at.value = toLocalInput(campaign?.closes_at);
  f.is_cancelled.checked = Boolean(campaign?.is_cancelled);
  $('[data-cancel-row]', form).hidden = !campaign;
  $('[data-slug-note]', form).textContent = campaign ? 'can’t be changed' : 'auto-generated from the title';
  // Editing a campaign whose linked coupon is a Matchday coupon edits that coupon; otherwise link an existing one.
  const linked = campaign?.coupon;
  const ownMatchday = Boolean(campaign && linked && /MATCHDAY/i.test(linked.coupon_type || ''));
  f.coupon_mode.value = campaign && !ownMatchday && campaign.coupon_id ? 'existing' : 'new';
  f.coupon_code.value = ownMatchday ? linked.code : '';
  f.discount_value.value = ownMatchday && linked.discount_value ? linked.discount_value : campaign?.discount_percentage || 15;
  f.coupon_description.value = ownMatchday ? linked.description || '' : '';
  fillCouponSelect(campaign?.coupon_id || '');
  couponMode();
  for (const side of ['home', 'away']) { $('[data-pick-search="' + side + '"]', form).value = ''; renderPicker(side); }
  $('[data-save] [data-label]', form).textContent = campaign ? 'Save changes' : 'Create campaign';
  if (!drawer.open) drawer.showModal();
  f.match_title.focus();
}
const closeDrawer = () => { if (drawer.open) drawer.close(); };

form.elements.match_title.addEventListener('input', () => { if (!editing) form.elements.slug.value = slugify(form.elements.match_title.value); });
for (const side of ['home', 'away']) {
  form.elements[side + '_team'].addEventListener('input', () => renderPicker(side));
  $('[data-pick-search="' + side + '"]', form).addEventListener('input', () => renderPicker(side));
}
form.addEventListener('change', e => {
  const cb = e.target.closest('input[data-pick]');
  if (cb) {
    const side = cb.dataset.pick;
    cb.checked ? picks[side].add(cb.value) : picks[side].delete(cb.value);
    renderPicker('home'); renderPicker('away');
    setError('products', '');
  }
  if (e.target.name === 'coupon_mode') couponMode();
});
$('[data-default-window]', form).addEventListener('click', () => {
  const k = fromLocalInput(form.elements.kickoff_at.value);
  if (!k) { setError('kickoff_at', 'Enter the kickoff first.'); form.elements.kickoff_at.focus(); return; }
  const t = Date.parse(k);
  form.elements.opens_at.value = toLocalInput(new Date(t - 5 * 864e5).toISOString());
  form.elements.closes_at.value = istDay(t + 864e5) + 'T23:59';
  setError('kickoff_at', ''); setError('opens_at', ''); setError('closes_at', '');
});
$$('[data-drawer-close], [data-close]', drawer).forEach(b => b.addEventListener('click', closeDrawer));
drawer.addEventListener('click', e => { if (e.target === drawer) closeDrawer(); });

function validate(body) {
  const errors = {};
  if (!body.match_title) errors.match_title = 'Enter the match title.';
  if (!body.home_team) errors.home_team = 'Enter the home team.';
  if (!body.away_team) errors.away_team = 'Enter the away team.';
  if (!body.kickoff_at) errors.kickoff_at = 'Enter the kickoff date and time.';
  if (!body.opens_at) errors.opens_at = 'Enter when the offer opens.';
  if (!body.closes_at) errors.closes_at = 'Enter when the offer closes.';
  if (body.opens_at && body.closes_at && Date.parse(body.closes_at) <= Date.parse(body.opens_at)) errors.closes_at = 'The offer must close after it opens.';
  if (!body.home_product_ids.length && !body.away_product_ids.length) errors.products = 'Choose at least one jersey for the home or away side.';
  if (body.coupon.mode === 'new' && !/^[A-Z0-9][A-Z0-9_-]{1,23}$/.test(body.coupon.code)) errors.coupon_code = 'Enter a coupon code of 2 to 24 letters, digits, - or _.';
  if (body.coupon.mode === 'new' && !(body.coupon.discount_value > 0 && body.coupon.discount_value <= 100)) errors.discount_value = 'Enter a discount between 1 and 100%.';
  if (body.coupon.mode === 'existing' && !body.coupon.coupon_id) errors.coupon = 'Choose an existing coupon to link.';
  return errors;
}

form.addEventListener('submit', async e => {
  e.preventDefault();
  clearErrors();
  const f = form.elements;
  const mode = f.coupon_mode.value;
  const body = {
    match_title: f.match_title.value.trim(), slug: f.slug.value.trim(), home_team: f.home_team.value.trim(), away_team: f.away_team.value.trim(), competition: f.competition.value.trim(),
    kickoff_at: fromLocalInput(f.kickoff_at.value), opens_at: fromLocalInput(f.opens_at.value), closes_at: fromLocalInput(f.closes_at.value),
    home_product_ids: [...picks.home], away_product_ids: [...picks.away],
    coupon: mode === 'existing' ? { mode, coupon_id: f.coupon_id.value } : { mode, code: f.coupon_code.value.trim().toUpperCase().replace(/\s+/g, ''), discount_value: Number(f.discount_value.value), description: f.coupon_description.value.trim() },
    ...(editing && { campaign_id: editing.campaign_id, is_cancelled: f.is_cancelled.checked })
  };
  const errors = validate(body);
  if (Object.keys(errors).length) { for (const [k, m] of Object.entries(errors)) setError(k, m); formError('Check the marked fields.'); return; }
  const button = $('[data-save]', form);
  await busy(button, 'Saving…', async () => {
    try {
      const r = await api('/api/admin/matchday', { method: editing ? 'PUT' : 'POST', body });
      closeDrawer();
      await refresh();
      flash((editing ? 'Saved ' : 'Created ') + (r.campaign?.match_title || body.match_title) + '.');
    } catch (err) {
      if (err instanceof ApiError && err.fields) { for (const [k, m] of Object.entries(err.fields)) setError(k, m); }
      formError(err instanceof ApiError && err.status === 403 ? 'Admin access required.' : problem(err));
    }
  });
});

async function refresh() {
  try {
    data = await api('/api/admin/matchday');
    renderList();
  } catch (err) { flash('Saved, but the list couldn’t refresh: ' + problem(err)); }
}
let flashTimer;
function flash(msg) { const el = $('[data-flash]', box); el.textContent = msg; el.hidden = false; clearTimeout(flashTimer); flashTimer = setTimeout(() => { el.hidden = true; }, 6000); }

box.addEventListener('click', e => {
  if (e.target.closest('[data-new-campaign]')) openDrawer(null);
  const edit = e.target.closest('[data-edit]');
  if (edit) { const c = (data.campaigns || []).find(x => x.campaign_id === edit.dataset.edit); if (c) openDrawer(c); }
  const chip = e.target.closest('[data-status-filter]');
  if (chip) { filter = chip.dataset.statusFilter; $$('[data-status-filter]', box).forEach(b => b.setAttribute('aria-pressed', String(b === chip))); renderList(); }
  if (e.target.closest('[data-admin-retry]')) load();
});
$('[data-admin-search]', box).addEventListener('input', e => { query = e.target.value; if (data) renderList(); });
$('[data-admin-nav]', box)?.addEventListener('click', () => setNav(!document.documentElement.classList.contains('adm-nav-open')));
$('[data-admin-nav-close]', box)?.addEventListener('click', () => setNav(false));
$('[data-admin-side]', box)?.addEventListener('click', e => { if (e.target.closest('a')) setNav(false); });
addEventListener('keydown', e => { if (e.key === 'Escape') setNav(false); });
matchMedia('(min-width:1000px)').addEventListener('change', e => { if (e.matches) setNav(false); });

/* ---------- Sign-in (same Firebase flow as the account page) ---------- */
let currentEmail = '';
$('[data-google]', box)?.addEventListener('click', e => busy(e.currentTarget, 'Opening Google…', async () => {
  say('google', '');
  try { await withGoogle(); } catch (err) { say('google', problem(err)); }
}));
$$('[data-way]', box).forEach(b => b.addEventListener('click', () => {
  $$('[data-way]', box).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  $$('[data-way-panel]', box).forEach(p => { p.hidden = p.dataset.wayPanel !== b.dataset.way; });
}));
const emailForm = $('[data-email-form]', box), phoneForm = $('[data-phone-form]', box), codeForm = $('[data-code-form]', box);
emailForm.addEventListener('submit', e => {
  e.preventDefault();
  const email = emailForm.elements.email.value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { say('out', 'Enter a valid email address.'); return; }
  busy(emailForm.querySelector('button'), 'Sending…', async () => {
    try {
      await sendLink(email, 'admin/');
      $('[data-sent-to]', box).textContent = email;
      emailForm.hidden = true; $('[data-link-sent]', box).hidden = false;
    } catch (err) { say('out', problem(err)); }
  });
});
$('[data-link-again]', box).addEventListener('click', () => { emailForm.hidden = false; $('[data-link-sent]', box).hidden = true; emailForm.elements.email.focus(); });
let confirmCode = null;
phoneForm.addEventListener('submit', e => {
  e.preventDefault();
  const number = phoneNumber(phoneForm.elements.phone.value);
  if (!number) { say('out', 'Enter a 10-digit mobile number.'); return; }
  busy(phoneForm.querySelector('button'), 'Sending…', async () => {
    try {
      confirmCode = await sendCode(number, $('[data-robot-check]', box));
      $('[data-code-to]', box).textContent = number;
      phoneForm.hidden = true; codeForm.hidden = false; codeForm.elements.code.focus();
    } catch (err) { say('out', problem(err)); }
  });
});
codeForm.addEventListener('submit', e => {
  e.preventDefault();
  if (!confirmCode) return;
  busy(codeForm.querySelector('button'), 'Checking…', async () => {
    try { await confirmCode(codeForm.elements.code.value.trim()); } catch (err) { say('code', problem(err)); }
  });
});
$('[data-code-back]', box).addEventListener('click', () => { codeForm.hidden = true; phoneForm.hidden = false; });
$$('[data-sign-out]', box).forEach(b => b.addEventListener('click', () => busy(b, 'Signing out…', async () => { try { await signOut(); } catch (err) { flash(problem(err)); } })));

async function begin() {
  if (!box) return;
  if (!(await authEnabled())) { say('out', 'Sign-in isn’t available here right now.'); state('out'); return; }
  try {
    if (await cameFromLink()) {
      const email = linkEmail() || prompt('Confirm the email address the sign-in link was sent to') || '';
      if (email) await finishLink(email.trim());
      history.replaceState(null, '', location.pathname);
    }
  } catch (err) { say('out', problem(err)); }
  await onUser(user => {
    currentEmail = user?.email || user?.phoneNumber || '';
    if (!user) { data = null; closeDrawer(); session(false); state('out'); return; }
    $$('[data-admin-as], [data-denied-as]', box).forEach(el => { el.textContent = currentEmail || 'this account'; });
    load();
  });
}
begin();
