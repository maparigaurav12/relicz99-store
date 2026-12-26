import { esc, money, normalise, searchItems, waLink, requestMessage, requestLabel } from './shared.js';
import { $, $$, catalog, exeqra, extraCardHTML } from './ui.js';

const grid = $('[data-grid]'), form = $('[data-filters]'), dialog = $('#filters');
const cards = $$('.card', grid).map((el, i) => ({ el, i, ...el.dataset, id: Number(el.dataset.id), price: Number(el.dataset.price) }));
const KEYS = ['team', 'kit', 'season', 'colour', 'price', 'size'];
let query = '', order = '';
let liveMatch = null; // slugs EXEQRA says match the current search and filters

const sortBox = $('[data-sort]'), sortOpen = $('.sort-open'), sortMenu = $('.sort-menu'), options = $$('[role=option]', sortMenu);
let at = 0;
function setOrder(value) {
  const chosen = options.find(o => o.dataset.value === value) || options[0];
  order = chosen.dataset.value;
  options.forEach(o => o.setAttribute('aria-selected', o === chosen));
  $('#sort-now').textContent = chosen.textContent;
}
const setRequest = (link, ...wanted) => { link.href = waLink(new URL(link.href).pathname.slice(1), requestMessage(...wanted)); };
const boxes = () => $$('input[type=checkbox]', form);
function setPicked(el, n) {
  if (!el) return;
  el.textContent = n || '';
  if (n) el.insertAdjacentHTML('beforeend', '<span class="sr"> selected</span>');
}

// On wide screens the filter panel sits beside the grid; on small ones it's a drawer.
const wide = matchMedia('(min-width:1000px)');
wide.addEventListener('change', () => { if (wide.matches && dialog?.open) dialog.close(); });

function fromURL() {
  const q = new URLSearchParams(location.search);
  query = (q.get('q') || '').trim();
  setOrder(q.get('sort') || '');
  form && boxes().forEach(i => { i.checked = q.getAll(i.name).includes(i.value); });
}
function toURL() {
  const q = new URLSearchParams();
  if (query) q.set('q', query);
  form && $$('input:checked', form).forEach(i => q.append(i.name, i.value));
  if (order) q.set('sort', order);
  const s = q.toString();
  history.replaceState(history.state, '', location.pathname + (s ? '?' + s : ''));
}
const has = (card, key, values) => !values.length || (key === 'price' ? values.includes(String(card.price)) : key === 'colour' ? card.colour.toLowerCase().split(' and ').some(c => values.some(v => v.toLowerCase() === c)) : key === 'size' ? card.size.split('|').some(s => values.includes(s)) : values.includes(card[key]));
const plural = n => n + (n === 1 ? ' jersey' : ' jerseys');

function render() {
  const picked = Object.fromEntries(KEYS.map(k => [k, form ? $$('input[name=' + k + ']:checked', form).map(i => i.value) : []]));
  let shown = query ? searchItems(cards, query) : cards;
  if (liveMatch) { const local = new Set(shown); shown = cards.filter(c => query ? local.has(c) || liveMatch.has(c.slug) : !c.live || liveMatch.has(c.slug)); }
  shown = shown.filter(c => KEYS.every(k => has(c, k, picked[k])));
  const compare = { new: (a, b) => b.id - a.id, low: (a, b) => a.price - b.price || a.i - b.i, high: (a, b) => b.price - a.price || a.i - b.i, az: (a, b) => a.name.localeCompare(b.name) }[order] || ((a, b) => a.i - b.i);
  const visible = new Set(shown);
  cards.forEach(c => { c.el.hidden = !visible.has(c); });
  grid.append(...[...cards].sort(compare).map(c => c.el));

  const chips = [...(query ? [['q', query, 'Search: ' + query]] : []), ...KEYS.flatMap(k => picked[k].map(v => [k, v, k === 'price' ? '₹' + Number(v).toLocaleString('en-IN') : v]))];
  const active = $('[data-active]');
  active.replaceChildren(...chips.map(([key, value, label]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = label; b.setAttribute('aria-label', 'Remove ' + label);
    b.onclick = () => { if (key === 'q') query = ''; else $$('input[name=' + key + ']', form).find(i => i.value === value).checked = false; apply(); ($('.chip', active) || sortOpen).focus(); };
    return b;
  }));
  if (chips.length > 1) {
    const all = document.createElement('button');
    all.type = 'button'; all.className = 'link clear-chips'; all.textContent = 'Clear all'; all.onclick = () => { clearAll(); sortOpen.focus(); };
    active.append(all);
  }
  const filters = chips.filter(c => c[0] !== 'q').length;
  setPicked($('[data-filter-count]'), filters);
  KEYS.forEach(k => setPicked($('[data-group=' + k + '] [data-picked]'), picked[k].length));
  $$('[data-clear-all]').forEach(b => { b.hidden = !chips.length; });
  $('[data-count]').textContent = plural(shown.length);
  const show = $('[data-show]'); if (show) show.textContent = 'Show ' + plural(shown.length);
  $('[data-empty]').hidden = shown.length > 0;
  grid.hidden = !shown.length;
  if (!shown.length) {
    $('[data-empty-text]').textContent = query ? 'We don’t list anything for “' + query + '”' + (filters ? ' with these filters.' : ' yet. We may still be able to find it for you.') : 'Remove a filter to see more jerseys.';
    setRequest($('[data-empty-ask]'), query);
  }
  const more = $('[data-request]'), ask = $('[data-request-ask]');
  more.hidden = !shown.length; // the empty state has its own request button
  setRequest(ask, query, ask.dataset.sport);
}
const remember = () => { try { sessionStorage.setItem('last-list', location.href); } catch {} };
function apply() { liveMatch = null; toURL(); render(); remember(); askLive(); }

form?.addEventListener('change', apply);
form?.addEventListener('submit', e => e.preventDefault());
function clearAll() { form && boxes().forEach(i => { i.checked = false; }); query = ''; apply(); }
$$('[data-clear]').forEach(b => b.addEventListener('click', () => {
  clearAll();
  if (b.hidden) (dialog.open ? $('[data-show]') : $('summary', form)).focus(); // the button hides itself once nothing is picked
}));

/* Team search: narrows the list of teams as you type, without touching the ones already picked */
const find = $('[data-team-find]'), teamList = $('[data-bounded]');
const teams = teamList ? $$('label', teamList).map(el => ({ el, box: $('input', el), terms: el.dataset.terms })) : [];
function fade() { // soften whichever edge has more teams behind it
  const { scrollTop: top, scrollHeight, clientHeight } = teamList;
  teamList.classList.toggle('more-up', top > 2);
  teamList.classList.toggle('more-down', top + clientHeight < scrollHeight - 2);
}
function findTeam() {
  const text = find.value.trim(), q = normalise(text);
  const found = new Set(q ? [...teams.filter(t => t.terms.includes(q)), ...searchItems(teams, q)] : text ? [] : teams);
  teams.forEach(t => { t.el.hidden = !found.has(t); });
  teamList.hidden = !found.size;
  $('[data-no-team]').textContent = found.size ? '' : 'No matching teams';
  const ask = $('[data-team-ask]');
  ask.hidden = found.size > 0;
  if (!ask.hidden) { setRequest(ask, text); ask.textContent = requestLabel(text); }
  $('[data-team-clear]').hidden = !find.value;
  teamList.scrollTop = 0;
  fade();
}
const pickedFirst = () => { teamList.append(...[...teams].sort((a, b) => b.box.checked - a.box.checked).map(t => t.el)); teamList.scrollTop = 0; };
if (find) {
  const reset = () => { find.value = ''; pickedFirst(); findTeam(); };
  find.addEventListener('input', findTeam);
  find.addEventListener('change', e => e.stopPropagation());
  find.addEventListener('keydown', e => {
    if (e.key === 'Escape' && find.value) { e.preventDefault(); e.stopPropagation(); reset(); }
  });
  $('[data-team-clear]').addEventListener('click', () => { reset(); find.focus(); });
  $('.filter-open').addEventListener('click', reset);
  teamList.addEventListener('scroll', fade, { passive: true });
  new ResizeObserver(fade).observe(teamList);
}

/* Sort menu */
function openSort(open, focus = true) {
  sortBox.classList.toggle('open', open);
  sortOpen.setAttribute('aria-expanded', open);
  if (open) { point(options.findIndex(o => o.dataset.value === order)); sortMenu.focus({ preventScroll: true }); }
  else if (focus) sortOpen.focus({ preventScroll: true });
}
function point(i) {
  at = (i + options.length) % options.length;
  options.forEach((o, n) => o.classList.toggle('at', n === at));
  sortMenu.setAttribute('aria-activedescendant', options[at].id);
}
function choose(i) { setOrder(options[i].dataset.value); apply(); openSort(false); }
const isOpen = () => sortBox.classList.contains('open');
sortOpen.addEventListener('click', () => openSort(!isOpen()));
sortOpen.addEventListener('keydown', e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openSort(true); } });
sortMenu.addEventListener('keydown', e => {
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }[e.key];
  if (to !== undefined) point(to);
  else if (e.key === 'Enter' || e.key === ' ') choose(at);
  else if (e.key === 'Escape') openSort(false);
  else if (e.key === 'Tab') return openSort(false);
  else {
    const next = e.key.length === 1 ? [...options.slice(at + 1), ...options.slice(0, at + 1)].find(o => o.textContent.toLowerCase().startsWith(e.key.toLowerCase())) : null;
    if (!next) return;
    point(options.indexOf(next));
  }
  e.preventDefault();
});
options.forEach((o, i) => {
  o.addEventListener('click', () => choose(i));
  o.addEventListener('pointermove', () => { if (at !== i) point(i); });
});
document.addEventListener('pointerdown', e => { if (isOpen() && !sortBox.contains(e.target)) openSort(false, false); });
sortBox.addEventListener('focusout', e => { if (isOpen() && e.relatedTarget && !sortBox.contains(e.relatedTarget)) openSort(false, false); });

fromURL(); render(); remember();

/* Live catalogue: the page works straight away from what was built, then EXEQRA's prices, stock and matches take over */
let live = null, asked = 0; // live: { api, sport } once the live catalogue has loaded
async function askLive() {
  const turn = ++asked;
  if (!live) return;
  const picked = k => $$('input[name=' + k + ']:checked', form).map(i => i.value), prices = picked('price').map(Number), sizes = picked('size');
  if (!query && !prices.length && !sizes.length) return;
  grid.setAttribute('aria-busy', 'true');
  let match = null;
  try { match = (await live.api.matching({ q: query, selectedSizes: sizes, sport: live.sport, minPrice: prices.length ? Math.min(...prices) : undefined, maxPrice: prices.length ? Math.max(...prices) : undefined, sortBy: { low: 'price_asc', high: 'price_desc', new: 'newest', az: 'name' }[order] })).slugs; } catch {}
  if (turn !== asked) return; // a newer search is already running
  grid.removeAttribute('aria-busy');
  liveMatch = match;
  render();
}
function setFacet(key, values, label = esc) {
  const box = $('.opts-' + key, form);
  if (!box) return;
  const on = new Set($$('input:checked', box).map(i => i.value));
  box.innerHTML = values.map(([v, n]) => '<label><input type="checkbox" name="' + key + '" value="' + esc(v) + '"' + (on.has(String(v)) ? ' checked' : '') + '><span>' + label(v) + '</span><small>' + n + '</small></label>').join('');
}
async function connect() {
  const api = await exeqra, data = await catalog();
  if (!api || !data.live) return;
  const { refreshCard } = await import('./live.js'), byId = new Map(data.products.map(p => [p.id, p]));
  const open = (p, all) => p.soldOut ? '' : (p.sizes || all).filter(s => !(p.soldOutSizes || []).includes(s)).join('|');
  const sports = {};
  cards.forEach(c => {
    const p = byId.get(c.id);
    if (!p?.live) return;
    Object.assign(c, { live: true, slug: p.path.split('/').at(-2), price: p.price, size: open(p, data.store.sizes) });
    if (p.sport) sports[p.sport] = (sports[p.sport] || 0) + 1;
    refreshCard(c.el, p);
  });
  // On a sport's own page, use the name EXEQRA has for that sport, learnt from the jerseys already here.
  const sport = $('[data-request-ask]').dataset.sport ? Object.keys(sports).sort((a, b) => sports[b] - sports[a])[0] : undefined;
  const extras = data.extra.filter(p => !$('[data-request-ask]').dataset.sport || (sport && p.sport === sport));
  extras.forEach((p, n) => {
    grid.insertAdjacentHTML('beforeend', extraCardHTML(p, data.store));
    cards.push({ el: grid.lastElementChild, i: 1000 + n, id: 1e6 - n, live: true, slug: p.slug, name: p.name, price: p.price, size: open(p, data.store.sizes), team: '', kit: '', season: '', colour: '', terms: normalise(p.name) });
  });
  const count = values => [...values.reduce((m, v) => m.set(v, (m.get(v) || 0) + 1), new Map())];
  setFacet('price', count(cards.map(c => c.price)).sort((a, b) => a[0] - b[0]), money);
  const sizes = [...new Set([...data.store.sizes, ...cards.flatMap(c => c.size.split('|').filter(Boolean))])];
  setFacet('size', sizes.map(s => [s, cards.filter(c => c.size.split('|').includes(s)).length]));
  live = { api, sport };
  fromURL();
  render();
  askLive();
}
if (exeqra) connect().catch(() => {});
if (find) { pickedFirst(); fade(); }
const tabs = $('.tabs'), tab = $('[aria-current]', tabs); // on narrow screens, bring the current sport into view
if (tab) tabs.scrollLeft = tab.offsetLeft - (tabs.clientWidth - tab.offsetWidth) / 2;
addEventListener('pageshow', remember);
