// Matchday Specials: the /matchday-specials/ page, and the matchday offer on a jersey's page.
// Campaign statuses (ACTIVE, UPCOMING, CLOSED) and their order come from GET /api/matchday, which uses the server clock.
// Jerseys, prices, photos and stock come from the live EXEQRA catalogue, and only jerseys with a size in stock are shown.
import { esc, money, priceOf } from './shared.js';
import { $, $$, root, catalog } from './ui.js';
import * as analytics from './analytics.js';

const REDUCED = matchMedia('(prefers-reduced-motion:reduce)').matches;

/* Team crests: always our own verified files first, then a monogram shield in the team colours. */
const CRESTS = new Set(['manchester-united', 'nottingham-forest', 'crystal-palace', 'arsenal', 'everton', 'manchester-city', 'sunderland', 'aston-villa', 'liverpool', 'ipswich', 'espanyol', 'fc-barcelona', 'real-madrid', 'getafe']);
const ALIAS = { 'man-utd': 'manchester-united', 'man-united': 'manchester-united', barcelona: 'fc-barcelona', barca: 'fc-barcelona', 'ipswich-town': 'ipswich', 'rcd-espanyol': 'espanyol', 'real-madrid-cf': 'real-madrid', 'getafe-cf': 'getafe', 'nottingham-forest-fc': 'nottingham-forest', 'arsenal-fc': 'arsenal', 'liverpool-fc': 'liverpool' };
const COLOURS = {
  'manchester-united': ['#da020e', '#ffe500'], 'nottingham-forest': ['#dd0000', '#ffffff'], 'crystal-palace': ['#1b458f', '#c4122e'], arsenal: ['#ef0107', '#ffffff'],
  everton: ['#003399', '#ffffff'], 'manchester-city': ['#6cabdd', '#1c2c5b'], sunderland: ['#eb172b', '#ffffff'], 'aston-villa': ['#670e36', '#95bfe5'],
  liverpool: ['#c8102e', '#00b2a9'], ipswich: ['#3a64a3', '#ffffff'], espanyol: ['#007fc8', '#ffffff'], 'fc-barcelona': ['#a50044', '#004d98'],
  'real-madrid': ['#1f2a5c', '#febd11'], getafe: ['#005999', '#ffffff']
};
const slugify = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export function crestSlug(team, slug) {
  for (const s of [slugify(slug), slugify(team)]) if (s) { const k = ALIAS[s] || s; if (CRESTS.has(k)) return k; }
  return '';
}
const coloursOf = key => COLOURS[key] || ['#3a3731', '#c39b45'];
const initialsOf = team => String(team || '').split(/\s+/).filter(w => !/^(fc|cf|afc|rcd)$/i.test(w)).map(w => w[0]).join('').slice(0, 3).toUpperCase() || '?';
function crestHTML(team, slug, size = '') {
  const key = crestSlug(team, slug), [a, b] = coloursOf(key);
  const mono = '<span class="md-mono" style="--mono-a:' + a + ';--mono-b:' + b + '" aria-hidden="true"><span>' + esc(initialsOf(team)) + '</span></span>';
  return '<span class="md-crest' + (size ? ' ' + size : '') + '" data-team="' + esc(team) + '">' +
    (key ? '<img src="' + root + 'assets/crests/' + key + '.svg" alt="' + esc(team) + ' crest" loading="lazy" decoding="async" data-crest>' : '') +
    (key ? '<template>' + mono + '</template>' : mono) + '</span>';
}
// A crest that fails to load is swapped for the monogram shield.
document.addEventListener('error', e => {
  const img = e.target;
  if (img instanceof HTMLImageElement && img.matches('img[data-md-photo]')) { const box = img.parentElement; img.remove(); box?.insertAdjacentHTML('beforeend', '<span class="md-jersey-nophoto">Photo unavailable</span>'); return; }
  if (!(img instanceof HTMLImageElement) || !img.matches('img[data-crest]')) return;
  const box = img.parentElement, t = box?.querySelector('template');
  img.remove();
  if (t) box.insertAdjacentHTML('beforeend', t.innerHTML);
}, true);

/* Time: shown in the visitor's own timezone. */
const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })();
const fmt = (v, opts) => { const t = Date.parse(v); return Number.isNaN(t) ? '' : new Intl.DateTimeFormat('en-IN', { ...opts, ...(tz && { timeZone: tz }) }).format(new Date(t)); };
const kickoffLabel = v => fmt(v, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const dateLabel = v => fmt(v, { weekday: 'short', day: 'numeric', month: 'short' });
const zoneLabel = () => { try { const p = new Intl.DateTimeFormat('en-IN', { timeZoneName: 'short', ...(tz && { timeZone: tz }) }).formatToParts(new Date()).find(x => x.type === 'timeZoneName'); return p ? p.value : ''; } catch { return ''; } };
function countdown(to, now) {
  let ms = Date.parse(to) - now;
  if (!(ms > 0)) return '';
  const d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4);
  return d ? d + 'd ' + h + 'h' : h ? h + 'h ' + m + 'm' : Math.max(1, m) + 'm';
}

/* Jerseys */
const exeqraId = p => String(p.productId || 'R99-P' + String(p.id).padStart(3, '0')).toUpperCase();
const purchasable = p => p && p.hasPage !== false && !p.soldOut && p.price > 0;
function sideProducts(c, side, products) {
  const ids = (side === 'home' ? c.home_product_ids : c.away_product_ids) || [];
  const team = side === 'home' ? c.home_team : c.away_team;
  let list = ids.map(id => products.find(p => exeqraId(p) === String(id).toUpperCase() || String(p.slug).toUpperCase() === String(id).toUpperCase())).filter(Boolean);
  // Campaigns that only list all product ids together: give each jersey to the side whose team it belongs to.
  if (!ids.length && !(side === 'home' ? c.away_product_ids : c.home_product_ids)?.length) {
    const all = (c.product_ids || []).map(id => products.find(p => exeqraId(p) === String(id).toUpperCase())).filter(Boolean);
    list = all.filter(p => slugify(p.team) === slugify(team) || crestSlug(p.team) && crestSlug(p.team) === crestSlug(team));
  }
  return list.filter(purchasable);
}
const sizesOf = p => (p.sizes || ['S', 'M', 'L', 'XL', 'XXL']).filter(s => !(p.soldOutSizes || []).includes(s));
const offerPrice = (price, pct) => price - Math.round(price * pct / 100);

/* Grey placeholder jersey for a side with no jersey in stock: a football kit silhouette in concrete grey, inline so it can never break. */
const PLACEHOLDER_JERSEY = '<svg class="md-jersey-placeholder" viewBox="0 0 500 560" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">' +
  '<defs><linearGradient id="md-ph-body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9c4b8" stop-opacity=".58"/><stop offset=".6" stop-color="#9a948a" stop-opacity=".46"/><stop offset="1" stop-color="#6b665c" stop-opacity=".5"/></linearGradient>' +
  '<linearGradient id="md-ph-sleeve" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9b4a8" stop-opacity=".5"/><stop offset="1" stop-color="#6b665c" stop-opacity=".46"/></linearGradient></defs>' +
  '<path d="M186 34 96 62 18 150l62 62 34-30-4 330c90 16 190 16 280 0l-4-330 34 30 62-62-78-88-90-28c-10 34-118 34-128 0Z" fill="url(#md-ph-body)" stroke="#dad6cd" stroke-opacity=".26" stroke-width="3" stroke-linejoin="round"/>' +
  '<path d="M96 62 18 150l62 62 34-30 14-104Z" fill="url(#md-ph-sleeve)" opacity=".55"/>' +
  '<path d="M404 62l78 88-62 62-34-30-14-104Z" fill="url(#md-ph-sleeve)" opacity=".55"/>' +
  '<path d="M186 34c10 34 118 34 128 0l-16-5c-8 22-88 22-96 0Z" fill="#dad6cd" fill-opacity=".38"/>' +
  '<path d="M186 34c10 34 118 34 128 0" fill="none" stroke="#f7f1e4" stroke-opacity=".25" stroke-width="4"/>' +
  '<path d="M80 186c-8 6-16 14-22 22M420 186c8 6 16 14 22 22" fill="none" stroke="#f7f1e4" stroke-opacity=".18" stroke-width="5" stroke-linecap="round"/>' +
  '<path d="M128 196c-2 100-4 210-6 306M372 196c2 100 4 210 6 306" fill="none" stroke="#100f0d" stroke-opacity=".12" stroke-width="3"/>' +
  '<path d="M112 486c90 14 186 14 276 0" fill="none" stroke="#f7f1e4" stroke-opacity=".16" stroke-width="3"/>' +
  '</svg>';
function jerseyHTML(p, c, side, state) {
  const team = side === 'home' ? c.home_team : c.away_team;
  const teamSlug = crestSlug(team, side === 'home' ? c.home_team_slug : c.away_team_slug) || slugify(team);
  const pct = c.discount_percentage || 15, now = priceOf(p, sizesOf(p).includes('M') ? 'M' : sizesOf(p)[0]), off = offerPrice(now, pct); // the price of the size picked by default on the jersey page
  const active = state === 'ACTIVE';
  const href = root + p.path + (active ? '?campaign=' + encodeURIComponent(c.slug) + '&team=' + encodeURIComponent(teamSlug) + (c.coupon_code ? '&code=' + encodeURIComponent(c.coupon_code) : '') : '');
  const sizes = sizesOf(p);
  return '<a class="md-jersey" href="' + esc(href) + '" data-md-jersey="' + esc(exeqraId(p)) + '">' +
    '<span class="md-jersey-photo">' + (p.image ? '<img src="' + esc(p.image) + '" alt="' + esc(p.name) + ' jersey" loading="lazy" decoding="async" data-md-photo>' : '<span class="md-jersey-nophoto">' + esc(p.name) + '</span>') + '</span>' +
    '<span class="md-jersey-text"><span class="md-jersey-name">' + esc(p.name) + '</span>' +
    '<span class="md-jersey-price">' + (active ? '<s>' + money(now) + '</s> <strong>' + money(off) + '</strong> <span class="md-jersey-off">with ' + esc(c.coupon_code) + '</span>' : '<strong>' + money(now) + '</strong>') + '</span>' +
    (sizes.length ? '<span class="md-jersey-sizes">Sizes ' + esc(sizes.join(' · ')) + '</span>' : '') +
    '<span class="md-jersey-cta">' + (active ? 'Choose this jersey' : 'View jersey') + ' <span aria-hidden="true">→</span></span></span></a>';
}

function sideHTML(c, side, products, state, otherCount = 0) {
  const team = side === 'home' ? c.home_team : c.away_team, slug = side === 'home' ? c.home_team_slug : c.away_team_slug;
  const key = crestSlug(team, slug), [a, b] = coloursOf(key);
  const list = sideProducts(c, side, products);
  const body = list.length
    ? (list.length > 1 ? '<p class="md-pick">Pick a kit</p>' : '') + '<div class="md-jerseys' + (list.length > 1 ? ' many' : '') + '">' + list.map(p => jerseyHTML(p, c, side, state)).join('') + '</div>'
    : (otherCount > 1 ? '<p class="md-pick md-ghost" aria-hidden="true">Pick a kit</p>' : '') + '<div class="md-jerseys' + (otherCount > 1 ? ' many' : '') + '"><div class="md-jersey md-jersey--unavailable" role="img" aria-label="' + esc(team) + ' jersey currently unavailable">' +
      '<span class="md-jersey-photo">' + PLACEHOLDER_JERSEY + '</span>' +
      '<span class="md-jersey-text"><span class="md-jersey-name">Jersey currently unavailable</span>' +
      '<span class="md-jersey-sizes">Not currently in stock</span>' +
      // Invisible lines matching the real jersey's price lines and call to action, so both sides end level.
      '<span class="md-jersey-price md-ghost" aria-hidden="true"><strong>&nbsp;</strong>' + (state === 'ACTIVE' ? '<span class="md-jersey-off">&nbsp;</span>' : '') + '</span>' +
      '<span class="md-jersey-cta md-ghost" aria-hidden="true">&nbsp;</span></span></div></div>';
  return '<div class="md-side md-' + side + (list.length ? '' : ' is-unavailable') + '" style="--team:' + a + ';--team-2:' + b + '" data-md-side="' + side + '">' +
    '<div class="md-side-team">' + crestHTML(team, slug) + '<h3>' + esc(team) + '</h3><span class="md-ha">' + (side === 'home' ? 'Home' : 'Away') + '</span></div>' + body + '</div>';
}

function offerHTML(c, state, now) {
  const pct = c.discount_percentage || 15;
  if (state === 'ACTIVE') return '<div class="md-offer"><p class="md-offer-badge"><strong>' + pct + '% off</strong> Matchday offer</p>' +
    (c.coupon_code ? '<p class="md-code"><span>Use code</span> <strong data-md-code>' + esc(c.coupon_code) + '</strong> <button type="button" class="md-copy" data-md-copy="' + esc(c.coupon_code) + '">Copy<span class="sr"> code ' + esc(c.coupon_code) + '</span></button></p>' : '') +
    '<p class="md-offer-note">Sign in and apply the code in your bag. It takes ' + pct + '% off this match’s jerseys only.</p></div>';
  if (state === 'UPCOMING') return '<div class="md-offer is-locked"><p class="md-offer-badge">' + pct + '% Matchday offer</p><p class="md-offer-note">Offer unlocks <time datetime="' + esc(c.opens_at) + '">' + esc(kickoffLabel(c.opens_at)) + '</time></p></div>';
  return '<div class="md-offer is-closed"><p class="md-offer-note">Matchday offer ended</p></div>';
}

function cardHTML(c, products, state, now) {
  const before = Date.parse(c.kickoff_at) > now;
  const cd = state === 'ACTIVE' && before ? countdown(c.kickoff_at, now) : state === 'UPCOMING' ? countdown(c.opens_at, now) : '';
  const cdLabel = state === 'UPCOMING' ? 'Offer opens in' : 'Kickoff in';
  return '<article class="md-card is-' + state.toLowerCase() + '" id="' + esc(c.slug) + '" data-campaign="' + esc(c.campaign_id) + '" aria-labelledby="' + esc(c.slug) + '-title">' +
    '<header class="md-card-head"><div class="md-meta"><span class="md-badge md-badge-' + state.toLowerCase() + '">' + state + '</span>' + (c.competition ? '<span class="md-comp">' + esc(c.competition) + '</span>' : '') + '</div>' +
    '<h3 class="sr" id="' + esc(c.slug) + '-title">' + esc(c.match_title) + '</h3>' +
    '<p class="md-when">' + (state === 'CLOSED' ? 'Played ' : 'Kickoff ') + '<time datetime="' + esc(c.kickoff_at) + '">' + esc(state === 'CLOSED' ? dateLabel(c.kickoff_at) : kickoffLabel(c.kickoff_at)) + '</time>' + (zoneLabel() && state !== 'CLOSED' ? ' <span class="md-tz">' + esc(zoneLabel()) + '</span>' : '') + '</p>' +
    (cd ? '<p class="md-count" data-md-countdown="' + esc(state === 'UPCOMING' ? c.opens_at : c.kickoff_at) + '"><span>' + cdLabel + '</span> <strong>' + esc(cd) + '</strong></p>' : '') +
    (state === 'ACTIVE' && !before ? '<p class="md-count"><span>Offer ends</span> <strong>' + esc(kickoffLabel(c.closes_at)) + '</strong></p>' : '') +
    '</header>' +
    '<div class="md-versus">' + sideHTML(c, 'home', products, state, sideProducts(c, 'away', products).length) + '<div class="md-vs" aria-hidden="true"><span>VS</span></div>' + sideHTML(c, 'away', products, state, sideProducts(c, 'home', products).length) + '</div>' +
    (state !== 'CLOSED' ? '<p class="md-choose">' + (state === 'ACTIVE' ? 'Choose your side' : 'Preview the jerseys') + '</p>' : '') +
    offerHTML(c, state, now) + '</article>';
}

/* Page */
const page = $('[data-matchday]');
let clockOffset = 0; // server time minus this browser's time
const serverNow = () => Date.now() + clockOffset;
let closedAll = [], closedShown = 4, products = [];

const apiBase = () => { try { return (JSON.parse(document.getElementById('auth')?.textContent || 'null')?.apiBaseUrl || '').replace(/\/+$/, ''); } catch { return ''; } };

async function loadCampaigns() {
  try {
    const r = await fetch(apiBase() + '/api/matchday', { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error(String(r.status));
    const data = await r.json();
    const t = Date.parse(data.server_now);
    if (!Number.isNaN(t)) clockOffset = t - Date.now();
    return data;
  } catch (e) {
    // /api/matchday didn't answer (for example a static preview without the API): read the normalized EXEQRA views directly.
    const data = await directCampaigns();
    if (!data) throw e;
    return data;
  }
}

/* Direct fallback: Public Matchday Campaigns + Matchday Campaign Products + Public Active Coupons, resolved the same way as the server. */
const exeqraCfg = (() => { try { return JSON.parse(document.getElementById('exeqra')?.textContent || 'null'); } catch { return null; } })();
const refId = v => {
  if (Array.isArray(v)) return v.length ? refId(v[0]) : '';
  if (v && typeof v === 'object') { const d = v.data && typeof v.data === 'object' ? v.data : v; return refId(d.coupon_id ?? d.campaign_id ?? d.product_id ?? d.value ?? d.id ?? ''); }
  return typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
};
const idsOf = v => Array.isArray(v) ? v.flatMap(idsOf) : String(v ?? '').split(/[,;|]/).map(x => x.trim()).filter(Boolean);
async function viewAll(key, fallback) {
  const view = exeqraCfg?.views?.[key] || fallback;
  if (!exeqraCfg?.baseUrl || !view) throw new Error('no view');
  const all = [], url = exeqraCfg.baseUrl.replace(/\/+$/, '') + '/api/public/views/' + encodeURIComponent(view) + '/query';
  for (let page = 1; page <= 10; page++) {
    const r = await fetch(url, { method: 'POST', credentials: 'omit', signal: AbortSignal.timeout(10000), headers: { 'Content-Type': 'application/json', ...(exeqraCfg.viewToken && { Authorization: 'Bearer ' + exeqraCfg.viewToken }) }, body: JSON.stringify({ page, limit: 100 }) });
    if (!r.ok) throw new Error(String(r.status));
    const data = await r.json(), records = Array.isArray(data?.records) ? data.records : [];
    all.push(...records.map(x => x?.data || x).filter(x => x && typeof x === 'object'));
    if (records.length < 100 || (Number.isFinite(data.total) && page * 100 >= data.total)) break;
  }
  return all;
}
async function directCampaigns() {
  let campaigns;
  try { campaigns = await viewAll('matchdayCampaigns', 'vw_af603cf8cd3005e0'); } catch { return null; }
  const [links, coupons] = await Promise.all([viewAll('matchdayCampaignProducts', 'vw_56be3ba36dec0f0a').catch(() => null), viewAll('coupons', 'vw_7a7c74a0c03ab585').catch(() => null)]);
  const now = Date.now(), list = [];
  for (const d of campaigns) {
    if (d.is_cancelled === true || /^(true|yes|1)$/i.test(String(d.is_cancelled ?? '')) || d.is_active === false) continue;
    const id = refId(d.campaign_id);
    const mine = (links || []).filter(m => refId(m.campaign_id) === id && !(m.is_active === false || /^(false|no|0)$/i.test(String(m.is_active ?? ''))));
    const home = mine.filter(m => String(m.side).toUpperCase() === 'HOME').map(m => refId(m.product_id)).filter(Boolean);
    const away = mine.filter(m => String(m.side).toUpperCase() === 'AWAY').map(m => refId(m.product_id)).filter(Boolean);
    const linked = (coupons || []).find(c => refId(d.coupon_id) && (refId(c.coupon_id) === refId(d.coupon_id) || String(c.code || '').toUpperCase() === refId(d.coupon_id).toUpperCase()));
    const kickoff = Date.parse(d.kickoff_at);
    const opens = d.opens_at ? Date.parse(d.opens_at) : kickoff - 5 * 864e5;
    let closes = d.closes_at ? Date.parse(d.closes_at) : NaN;
    if (Number.isNaN(closes) && !Number.isNaN(kickoff)) {
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(kickoff + 864e5));
      closes = Date.parse(day + 'T23:59:59.999+05:30');
    }
    if (Number.isNaN(opens) || Number.isNaN(closes)) continue;
    const pct = linked && /PERCENT/i.test(String(linked.discount_type || '')) && Number(linked.discount_value) > 0 ? Number(linked.discount_value) : Number(d.discount_percentage) || 15;
    const c = {
      campaign_id: id, slug: slugify(d.slug) || slugify(d.match_title), match_title: d.match_title || '', home_team: d.home_team || '', away_team: d.away_team || '',
      home_team_slug: slugify(d.home_team), away_team_slug: slugify(d.away_team), competition: d.competition || '',
      kickoff_at: Number.isNaN(kickoff) ? '' : new Date(kickoff).toISOString(), opens_at: new Date(opens).toISOString(), closes_at: new Date(closes).toISOString(),
      coupon_code: String(linked?.code || d.coupon_code || '').toUpperCase(), discount_percentage: pct,
      home_product_ids: mine.length ? home : idsOf(d.home_product_ids), away_product_ids: mine.length ? away : idsOf(d.away_product_ids),
      product_ids: mine.length ? [...home, ...away] : idsOf(d.eligible_product_ids),
      _k: Number.isNaN(kickoff) ? opens : kickoff
    };
    c.status = now < opens ? 'UPCOMING' : now <= closes ? 'ACTIVE' : 'CLOSED';
    list.push(c);
  }
  const asc = (a, b) => a._k - b._k || a.slug.localeCompare(b.slug);
  const clean = arr => arr.map(({ _k, ...c }) => c);
  clockOffset = 0;
  return {
    configured: true, server_now: new Date(now).toISOString(),
    active: clean(list.filter(c => c.status === 'ACTIVE').sort(asc)),
    upcoming: clean(list.filter(c => c.status === 'UPCOMING').sort(asc)).slice(0, 5),
    closed: clean(list.filter(c => c.status === 'CLOSED').sort((a, b) => -asc(a, b)))
  };
}

function renderClosed() {
  const box = $('[data-md-closed]', page), more = $('[data-md-more]', page);
  box.innerHTML = closedAll.slice(0, closedShown).map(c => cardHTML(c, products, 'CLOSED', serverNow())).join('');
  more.hidden = closedShown >= closedAll.length;
}

async function render() {
  const status = $('[data-md-status]', page), loading = $('[data-md-loading]', page);
  $('[data-md-failed]', page).hidden = true;
  loading.hidden = false;
  try {
    const [data, cat] = await Promise.all([loadCampaigns(), catalog().catch(() => ({ products: [] }))]);
    products = cat.products || [];
    const now = serverNow();
    const active = data.active || [], upcoming = (data.upcoming || []).slice(0, 5);
    closedAll = data.closed || [];
    $('[data-md-active]', page).innerHTML = active.map(c => cardHTML(c, products, 'ACTIVE', now)).join('');
    $('[data-md-upcoming]', page).innerHTML = upcoming.map(c => cardHTML(c, products, 'UPCOMING', now)).join('');
    $('#active-matches', page).hidden = !active.length;
    $('#upcoming-matches', page).hidden = !upcoming.length;
    $('#closed-matches', page).hidden = !closedAll.length;
    closedShown = 4;
    renderClosed();
    const none = !active.length && !upcoming.length && !closedAll.length;
    const empty = $('[data-md-empty]', page);
    empty.hidden = !none;
    if (none && data.configured === false) $('p', empty).textContent = 'Matchday campaigns aren’t published yet. Every jersey we list is in the shop.';
    status.textContent = none ? 'No matchday campaigns right now.' : active.length + ' active, ' + upcoming.length + ' upcoming and ' + closedAll.length + ' closed matchday campaigns.';
    if (!active.length && !none) { const cta = $('[data-md-cta]', page); cta.href = upcoming.length ? '#upcoming-matches' : '#closed-matches'; }
    if (location.hash.length > 1) { const target = document.getElementById(decodeURIComponent(location.hash.slice(1))); if (target) target.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' }); }
  } catch {
    loading.hidden = true;
    $('[data-md-failed]', page).hidden = false;
    status.textContent = 'Matchday Specials didn’t load.';
    return;
  }
  loading.hidden = true;
}

if (page) {
  render();
  $('[data-md-retry]', page)?.addEventListener('click', render);
  $('[data-md-more]', page)?.addEventListener('click', () => { closedShown += 4; renderClosed(); $$('.md-card', $('[data-md-closed]', page))[closedShown - 4]?.querySelector('a')?.focus({ preventScroll: true }); });
  $('[data-md-cta]', page)?.addEventListener('click', e => {
    const id = e.currentTarget.getAttribute('href').slice(1), target = document.getElementById(id);
    if (!target || target.hidden) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' });
    target.focus({ preventScroll: true });
  });
  page.addEventListener('click', e => { // a Matchday jersey opened from its card
    const a = e.target.closest('a.md-jersey');
    if (!a) return;
    const card = a.closest('[data-campaign]'), side = a.closest('[data-md-side]');
    const id = a.dataset.mdJersey, product = products.find(p => exeqraId(p) === id) || { productId: id, name: $('.md-jersey-name', a)?.textContent || '' };
    const sizes = product.sizes || [];
    analytics.selectPromotion({ campaignId: card?.dataset.campaign, matchTitle: card ? $('h3.sr', card)?.textContent : '', team: side ? $('.md-side-team h3', side)?.textContent : '', product: { ...product, price: priceOf(product, sizes.includes('M') || !sizes.length ? 'M' : sizes[0]) } }); // the size M price the card shows
  });
  page.addEventListener('click', async e => {
    const b = e.target.closest('[data-md-copy]');
    if (!b) return;
    const card = b.closest('[data-campaign]');
    analytics.matchdayCouponCopy(b.dataset.mdCopy, { campaignId: card?.dataset.campaign, matchTitle: card ? $('h3.sr', card)?.textContent : '' });
    try { await navigator.clipboard.writeText(b.dataset.mdCopy); b.firstChild.textContent = 'Copied'; } catch { b.firstChild.textContent = 'Copy failed'; }
    setTimeout(() => { b.firstChild.textContent = 'Copy'; }, 1800);
  });
  // Keep countdowns fresh, and reload when a campaign is due to open, kick off or close.
  setInterval(() => {
    const now = serverNow();
    $$('[data-md-countdown]', page).forEach(el => { const left = countdown(el.dataset.mdCountdown, now); if (left) $('strong', el).textContent = left; else render(); });
  }, 30000);
}

/* Jersey page: show the matchday offer when this jersey belongs to an active campaign. */
const productTag = $('#product');
if (productTag && $('.pdp .buy')) showProductOffer().catch(() => {});

async function showProductOffer() {
  const { product } = JSON.parse(productTag.textContent);
  let link = null;
  try { link = JSON.parse(sessionStorage.getItem('r99-matchday') || 'null'); } catch {}
  if (link && link.path !== location.pathname) link = null;
  const data = await loadCampaigns();
  const id = 'R99-P' + String(product.id).padStart(3, '0');
  const mine = c => [...(c.product_ids || []), ...(c.home_product_ids || []), ...(c.away_product_ids || [])].map(x => String(x).toUpperCase()).includes(id);
  const active = (data.active || []).filter(mine);
  if (!active.length) return;
  const c = (link && active.find(x => x.slug === link.campaign)) || active[0];
  const draw = price => {
    const buy = $('.pdp .buy'), priceEl = $('.buy-price', buy);
    if (!buy || !priceEl || priceEl.getAttribute('aria-busy') === 'true' || !(price > 0)) return false;
    const shown = Number(String(priceEl.textContent).replace(/[^\d.]/g, ''));
    if (shown > 0) price = shown; // the price the shopper sees, after any size change
    const pct = c.discount_percentage || 15, off = offerPrice(price, pct);
    const side = (c.home_product_ids || []).map(x => String(x).toUpperCase()).includes(id) ? c.home_team : (c.away_product_ids || []).map(x => String(x).toUpperCase()).includes(id) ? c.away_team : '';
    const html = '<aside class="md-pdp" data-md-pdp data-campaign="' + esc(c.campaign_id) + '" aria-label="Matchday offer"><p class="md-pdp-kicker"><span class="md-badge md-badge-active">Active</span> ' + pct + '% Matchday Offer</p>' +
      '<p class="md-pdp-match">' + esc(c.match_title) + (side ? ' · ' + esc(side) : '') + '</p>' +
      '<p class="md-pdp-price"><strong>' + money(off) + '</strong> <s>' + money(price) + '</s> <span>with the matchday code</span></p>' +
      (c.coupon_code ? '<p class="md-code"><span>Code</span> <strong>' + esc(c.coupon_code) + '</strong> <button type="button" class="md-copy" data-md-pdp-copy="' + esc(c.coupon_code) + '">Copy<span class="sr"> code ' + esc(c.coupon_code) + '</span></button></p>' : '') +
      '<p class="md-pdp-note" data-md-pdp-note>Sign in to apply the code in your bag. The ' + pct + '% applies only to this match’s jerseys.</p>' +
      '<a class="md-pdp-back" href="' + root + 'matchday-specials/#' + esc(c.slug) + '">Back to the match</a></aside>';
    $('[data-md-pdp]', buy)?.remove();
    priceEl.insertAdjacentHTML('afterend', html);
    return true;
  };
  // The live price arrives after EXEQRA answers; wait for the price placeholder to clear.
  if (!draw(product.price)) {
    const priceEl = $('.pdp .buy-price');
    if (priceEl) { const mo = new MutationObserver(() => { if (draw(product.price)) mo.disconnect(); }); mo.observe(priceEl, { attributes: true, childList: true, subtree: true }); setTimeout(() => { draw(product.price); mo.disconnect(); }, 15000); }
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-md-pdp-copy]');
    if (!b) return;
    const box = b.closest('[data-md-pdp]');
    analytics.matchdayCouponCopy(b.dataset.mdPdpCopy, { campaignId: box?.dataset.campaign, matchTitle: box ? $('.md-pdp-match', box)?.textContent.split(' · ')[0] : '' });
    try { await navigator.clipboard.writeText(b.dataset.mdPdpCopy); b.firstChild.textContent = 'Copied'; } catch { b.firstChild.textContent = 'Copy failed'; }
    setTimeout(() => { b.firstChild.textContent = 'Copy'; }, 1800);
  });
  // Signed in, a code carried over from the match is saved on the bag, and the note says so.
  if (link?.code && link.code === c.coupon_code) {
    try {
      const cart = await import('./cart.js');
      if (cart.codes().includes(c.coupon_code)) { const n = $('[data-md-pdp-note]'); if (n) n.textContent = c.coupon_code + ' is saved on your bag. Sign in to apply it at checkout.'; }
    } catch {}
  }
}
