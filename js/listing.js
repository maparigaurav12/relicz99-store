import { syncSaved } from './wishlist.js';
import { esc, money, normalise, searchItems, waLink, requestMessage, requestLabel } from './shared.js';
import { $, $$, root, catalog, exeqra, cardHTML } from './ui.js';

const grid = $('[data-grid]'), form = $('[data-filters]'), dialog = $('#filters');
let cards = []; // drawn from EXEQRA by connect(); the page is built with loading skeletons only
const KEYS = ['team', 'kit', 'season', 'colour', 'price', 'size'];
let query = '', order = '';
const sportParam = (new URLSearchParams(location.search).get('sport') || '').trim(); // /jerseys/?sport=<slug> lists one EXEQRA category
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
  if (sportParam) q.set('sport', sportParam);
  const s = q.toString();
  history.replaceState(history.state, '', location.pathname + (s ? '?' + s : ''));
}
const plural = n => n + (n === 1 ? ' jersey' : ' jerseys');

function render() {
  const picked = Object.fromEntries(KEYS.map(k => [k, form ? $$('input[name=' + k + ']:checked', form).map(i => i.value) : []]));
  let shown = query ? searchItems(cards, query) : cards;
  if (liveMatch) { const local = new Set(shown); shown = cards.filter(c => query ? local.has(c) || liveMatch.has(c.slug) : !c.live || liveMatch.has(c.slug)); }
  shown = shown.filter(c => KEYS.every(k => has(c, k, picked[k])));
  const compare = { new: (a, b) => (b.created || 0) - (a.created || 0) || a.i - b.i, low: (a, b) => a.price - b.price || a.i - b.i, high: (a, b) => b.price - a.price || a.i - b.i, az: (a, b) => a.name.localeCompare(b.name) }[order] || ((a, b) => a.i - b.i);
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
  if (cards.some(c => c.live)) $('[data-count]').textContent = plural(shown.length);
  const show = $('[data-show]'); if (show) show.textContent = 'Show ' + plural(shown.length);
  $('[data-empty]').hidden = shown.length > 0 || !cards.some(c => c.live);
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

/* Team search: narrows the list of teams as you type, without touching the ones already picked.
   The Team facet is drawn from EXEQRA after load, so everything here looks the elements up when it runs. */
const findBox = () => $('[data-team-find]', form), teamBox = () => $('[data-bounded]', form);
const teamRows = () => { const list = teamBox(); return list ? $$('label', list).map(el => ({ el, box: $('input', el), terms: el.dataset.terms })) : []; };
function fade() { // soften whichever edge has more teams behind it
  const teamList = teamBox();
  if (!teamList) return;
  const { scrollTop: top, scrollHeight, clientHeight } = teamList;
  teamList.classList.toggle('more-up', top > 2);
  teamList.classList.toggle('more-down', top + clientHeight < scrollHeight - 2);
}
function findTeam() {
  const find = findBox(), teamList = teamBox();
  if (!find || !teamList) return;
  const teams = teamRows();
  const text = find.value.trim(), q = normalise(text);
  const found = new Set(q ? [...teams.filter(t => t.terms.includes(q)), ...searchItems(teams, q)] : text ? [] : teams);
  teams.forEach(t => { t.el.hidden = !found.has(t); });
  teamList.hidden = !found.size;
  $('[data-no-team]', form).textContent = found.size ? '' : 'No matching teams';
  const ask = $('[data-team-ask]', form);
  ask.hidden = found.size > 0;
  if (!ask.hidden) { setRequest(ask, text); ask.textContent = requestLabel(text); }
  $('[data-team-clear]', form).hidden = !find.value;
  teamList.scrollTop = 0;
  fade();
}
const pickedFirst = () => { const teamList = teamBox(); if (!teamList) return; teamList.append(...teamRows().sort((a, b) => b.box.checked - a.box.checked).map(t => t.el)); teamList.scrollTop = 0; };
if (form) {
  const reset = () => { const find = findBox(); if (!find) return; find.value = ''; pickedFirst(); findTeam(); };
  form.addEventListener('input', e => { if (e.target.matches('[data-team-find]')) findTeam(); });
  form.addEventListener('change', e => { if (e.target.matches('[data-team-find]')) e.stopPropagation(); });
  form.addEventListener('keydown', e => {
    if (e.target.matches('[data-team-find]') && e.key === 'Escape' && e.target.value) { e.preventDefault(); e.stopPropagation(); reset(); }
  });
  form.addEventListener('click', e => { if (e.target.closest('[data-team-clear]')) { reset(); findBox()?.focus(); } });
  form.addEventListener('scroll', e => { if (e.target.matches?.('[data-bounded]')) fade(); }, { passive: true, capture: true });
  $('.filter-open')?.addEventListener('click', reset);
}

/* Sort menu */
function openSort(open, focus = true) {
  sortBox.classList.toggle('open', open);
  sortOpen.setAttribute('aria-expanded', open);
  if (open) { point(options.findIndex(o => o.dataset.value === order)); sortMenu.focus({ preventScroll: true }); }
  else if (focus) sortOpen.focus({ preventScroll: true });
}
function point(i) {
  const n = options.length, step = ((i - at) % n + n) % n > n / 2 ? -1 : 1;
  at = (i % n + n) % n;
  for (let k = 0; k < n && options[at].hidden; k++) at = (at + step + n) % n;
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
/* Facets, tabs, intro and sort options, all from the EXEQRA jerseys on this page */
const TEAM_SEARCH_FROM = 6; // a shorter list of teams is quicker to read than to search
const storeCfg = (() => { try { return JSON.parse($('#store').textContent); } catch { return {}; } })();
const aliases = storeCfg.teamAliases || {};
const teamTerms = name => normalise([name, ...(aliases[name] || [])].join(' '));
const searchIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>';
const closeIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19"/></svg>';
const coloursOf = c => (c.colour || '').split(' and ').map(x => x.trim()).filter(Boolean).map(x => x[0].toUpperCase() + x.slice(1));
const tally = values => [...values.reduce((m, v) => m.set(v, (m.get(v) || 0) + 1), new Map())];
const byName = (a, b) => String(a[0]).localeCompare(b[0]);
const kitOf = c => c.kit || (c.category === 'Football' ? 'Home' : ''); // a football shirt with no kit named is a home shirt
function facetValues(key, sizes) {
  if (key === 'team') return tally(cards.map(c => c.team).filter(Boolean)).sort(byName);
  if (key === 'kit') return tally(cards.map(kitOf).filter(Boolean)).sort(byName);
  if (key === 'season') { const all = tally(cards.map(c => c.season).filter(Boolean)); return all.length > 1 ? all.sort((a, b) => String(b[0]).localeCompare(String(a[0]))) : []; }
  if (key === 'colour') return tally(cards.flatMap(coloursOf)).sort(byName);
  if (key === 'price') return tally(cards.map(c => c.price)).sort((a, b) => a[0] - b[0]);
  if (key === 'size') return sizes.map(s => [s, cards.filter(c => c.size.split('|').includes(s)).length]);
  return [];
}
const FACETS = [['team', 'Team'], ['kit', 'Kit'], ['season', 'Season'], ['colour', 'Colour'], ['price', 'Price'], ['size', 'Size']];
function drawFacets(sizes) {
  if (!form) return;
  const checked = $$('input:checked', form).map(i => [i.name, i.value]);
  const findText = findBox()?.value || '';
  form.innerHTML = FACETS.map(([key, label]) => {
    const values = facetValues(key, sizes);
    if (!values.length || (key === 'price' && values.length < 2 && !checked.some(([k]) => k === 'price'))) return '';
    const find = key === 'team' && values.length >= TEAM_SEARCH_FROM;
    return '<details open data-group="' + key + '"><summary>' + label + '<span class="picked" data-picked></span></summary>' +
      (find ? '<div class="team-find">' + searchIcon + '<input type="text" role="searchbox" data-team-find aria-label="Search team" placeholder="Search team" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"><button type="button" class="icon" data-team-clear aria-label="Clear team search" hidden>' + closeIcon + '</button></div>' : '') +
      '<div class="opts opts-' + key + (find ? ' bounded" data-bounded' : '"') + '>' + values.map(([v, n]) => '<label' + (find ? ' data-terms="' + esc(teamTerms(v)) + '"' : '') + '><input type="checkbox" name="' + key + '" value="' + esc(v) + '"' + (checked.some(([k, x]) => k === key && x === String(v)) ? ' checked' : '') + '><span>' + (key === 'price' ? money(v) : esc(v)) + '</span><small>' + n + '</small></label>').join('') + '</div>' +
      (find ? '<p class="no-team" role="status" data-no-team></p><a class="link team-ask" data-team-ask target="_blank" rel="noopener" href="' + esc(waLink(new URL($('[data-empty-ask]').href).pathname.slice(1), requestMessage())) + '" hidden>' + requestLabel() + '</a>' : '') + '</details>';
  }).join('');
  form.removeAttribute('aria-busy');
  if (findText && findBox()) { findBox().value = findText; findTeam(); }
  pickedFirst(); fade();
}
const has = (card, key, values) => !values.length || (key === 'price' ? values.includes(String(card.price)) : key === 'colour' ? card.colour.toLowerCase().split(' and ').some(c => values.some(v => v.toLowerCase() === c.trim())) : key === 'size' ? card.size.split('|').some(s => values.includes(s)) : key === 'kit' ? values.includes(kitOf(card)) : values.includes(card[key]));

const sportPages = new Set(storeCfg.sportPages || []);
const sportHref = slug => root + (sportPages.has(slug) ? slug + '/' : 'jerseys/?sport=' + encodeURIComponent(slug));
const inCat = (p, c) => p.categoryIds.includes(c.id) || p.category === c.name || p.sport === c.name;
function drawTabs(data, current) {
  const tabs = $('[data-sport-tabs]');
  if (!tabs) return;
  const rows = [['jerseys/', 'All', data.products.length, !current], ...data.categories.filter(c => !c.parent).map(c => {
    const href = sportPages.has(c.slug) ? c.slug + '/' : 'jerseys/?sport=' + encodeURIComponent(c.slug);
    return [href, c.label || c.name, data.products.filter(p => inCat(p, c)).length, current?.id === c.id];
  })];
  tabs.innerHTML = rows.map(([href, label, n, on]) => '<a href="' + root + href + '"' + (on ? ' aria-current="page"' : '') + '>' + esc(label) + ' <span>' + n + '</span></a>').join('');
  tabs.removeAttribute('aria-busy');
  const tab = $('[aria-current]', tabs);
  if (tab) tabs.scrollLeft = tab.offsetLeft - (tabs.clientWidth - tab.offsetWidth) / 2;
}
const listOf = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
function drawIntro(items, cat) {
  const el = $('[data-intro]');
  if (!el) return;
  const teams = [...new Set(items.map(p => p.team).filter(Boolean))];
  const prices = items.map(p => p.price), lo = Math.min(...prices), hi = Math.max(...prices);
  const price = !items.length ? '' : lo === hi ? money(lo) : money(lo) + ' to ' + money(hi);
  const sizes = storeCfg.sizes || [];
  const parts = [plural(items.length) + (teams.length ? ' from ' + teams.length + (teams.length === 1 ? ' team' : ' teams') : '')];
  if (price) parts.push(price + ' each');
  if (sizes.length) parts.push('in sizes ' + sizes[0] + (sizes.length > 1 ? ' to ' + sizes.at(-1) : ''));
  el.textContent = items.length ? parts.join(', ') + '.' : 'No jerseys are listed here right now.';
  el.removeAttribute('aria-busy');
  const pic = $('[data-list-photo]');
  if (pic && cat?.image) { pic.innerHTML = '<img src="' + esc(cat.image) + '" sizes="(min-width:700px) 30vw, 50vw" alt="" decoding="async">'; pic.hidden = false; }
}
function drawSort(items) {
  const varies = new Set(items.map(p => p.price)).size > 1;
  $$('[role=option]', sortMenu).forEach(o => { if (o.dataset.value === 'low' || o.dataset.value === 'high') o.hidden = !varies; });
  if (!varies && (order === 'low' || order === 'high')) setOrder('');
}

let loaded = false;
async function connect() {
  let data;
  try { data = await catalog(); } catch { $('[data-count]').textContent = ''; grid.innerHTML = ''; return; } // live.js shows the error and its Try again button, which fires 'catalog' when it works
  const api = await exeqra;
  const open = (p, all) => p.soldOut ? '' : (p.sizes || all).filter(s => !(p.soldOutSizes || []).includes(s)).join('|');
  const tabs = $('[data-sport-tabs]');
  const pageSport = tabs?.dataset.sport || '';
  const wanted = pageSport || sportParam;
  const cat = wanted ? data.categories.find(c => c.slug === wanted || c.name.toLowerCase() === wanted.toLowerCase()) : null;
  const items = wanted ? (cat ? data.products.filter(p => inCat(p, cat)) : []) : data.products;
  if (!pageSport && sportParam && cat) { // a category listed through ?sport= takes its name as the heading
    const title = (cat.label || cat.name) + ' jerseys';
    $('[data-list-title]').textContent = title;
    const crumb = $('.crumbs [aria-current]'); if (crumb) crumb.textContent = title;
    document.title = title + ' | ' + ($('meta[property="og:site_name"]')?.content || 'Relicz99');
    const ask = $('[data-request-ask]'); if (ask) ask.dataset.sport = cat.name;
  }
  grid.innerHTML = items.map(p => cardHTML(p, '(min-width:1000px) 26vw, (min-width:700px) 33vw, 50vw', true)).join('');
  grid.removeAttribute('aria-busy');
  grid.classList.toggle('pair', items.length < 3);
  cards = $$('.card', grid).map((el, i) => ({ el, i, ...el.dataset, id: Number(el.dataset.id), price: Number(el.dataset.price) }));
  const byId = new Map(items.map(p => [p.id, p]));
  cards.forEach(c => { const p = byId.get(c.id); Object.assign(c, { live: true, slug: p.slug, price: p.price, size: open(p, data.store.sizes), category: p.category, created: Date.parse(p.createdAt || '') || 0 }); });
  const sizes = [...new Set([...data.store.sizes, ...cards.flatMap(c => c.size.split('|').filter(Boolean))])];
  drawFacets(sizes);
  drawTabs(data, wanted ? cat : null);
  drawIntro(items, cat);
  live = { api, sport: cat?.name || undefined };
  fromURL();
  drawSort(items);
  render();
  askLive();
  syncSaved();
  loaded = true;
}
document.addEventListener('catalog', () => { if (!loaded) connect(); });
if (exeqra) connect().catch(() => {});
addEventListener('pageshow', remember);
