import { searchItems, waLink } from './shared.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const grid = $('[data-grid]'), form = $('[data-filters]'), sort = $('[data-sort]'), dialog = $('#filters');
const cards = $$('.card', grid).map((el, i) => ({ el, i, ...el.dataset, id: Number(el.dataset.id), price: Number(el.dataset.price) }));
const KEYS = ['team', 'kit', 'season', 'colour', 'price', 'size'];
let query = '';

// On wide screens the filter panel sits beside the grid; on small ones it's a drawer.
const wide = matchMedia('(min-width:1000px)');
wide.addEventListener('change', () => { if (wide.matches && dialog?.open) dialog.close(); });

function fromURL() {
  const q = new URLSearchParams(location.search);
  query = (q.get('q') || '').trim();
  sort.value = q.get('sort') || '';
  if (sort.selectedIndex < 0) sort.value = '';
  form && $$('input', form).forEach(i => { i.checked = q.getAll(i.name).includes(i.value); });
}
function toURL() {
  const q = new URLSearchParams();
  if (query) q.set('q', query);
  form && $$('input:checked', form).forEach(i => q.append(i.name, i.value));
  if (sort.value) q.set('sort', sort.value);
  const s = q.toString();
  history.replaceState(history.state, '', location.pathname + (s ? '?' + s : ''));
}
const has = (card, key, values) => !values.length || (key === 'price' ? values.includes(String(card.price)) : key === 'colour' ? card.colour.toLowerCase().split(' and ').some(c => values.some(v => v.toLowerCase() === c)) : key === 'size' ? card.size.split('|').some(s => values.includes(s)) : values.includes(card[key]));
const plural = n => n + (n === 1 ? ' jersey' : ' jerseys');

function render() {
  const picked = Object.fromEntries(KEYS.map(k => [k, form ? $$('input[name=' + k + ']:checked', form).map(i => i.value) : []]));
  let shown = query ? searchItems(cards, query) : cards;
  shown = shown.filter(c => KEYS.every(k => has(c, k, picked[k])));
  const order = { new: (a, b) => b.id - a.id, low: (a, b) => a.price - b.price || a.i - b.i, high: (a, b) => b.price - a.price || a.i - b.i, az: (a, b) => a.name.localeCompare(b.name) }[sort.value] || ((a, b) => a.i - b.i);
  const visible = new Set(shown);
  cards.forEach(c => { c.el.hidden = !visible.has(c); });
  grid.append(...[...cards].sort(order).map(c => c.el));

  const chips = [...(query ? [['q', query, 'Search: ' + query]] : []), ...KEYS.flatMap(k => picked[k].map(v => [k, v, k === 'price' ? '₹' + Number(v).toLocaleString('en-IN') : v]))];
  const active = $('[data-active]');
  active.replaceChildren(...chips.map(([key, value, label]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = label; b.setAttribute('aria-label', 'Remove ' + label);
    b.onclick = () => { if (key === 'q') query = ''; else $$('input[name=' + key + ']', form).find(i => i.value === value).checked = false; apply(); ($('.chip', active) || sort).focus(); };
    return b;
  }));
  if (chips.length > 1) {
    const all = document.createElement('button');
    all.type = 'button'; all.className = 'link'; all.textContent = 'Clear all'; all.onclick = () => { clearAll(); sort.focus(); };
    active.append(all);
  }
  const filters = chips.filter(c => c[0] !== 'q').length;
  const badge = $('[data-filter-count]'); if (badge) badge.textContent = filters ? ' (' + filters + ')' : '';
  $('[data-count]').textContent = plural(shown.length);
  const show = $('[data-show]'); if (show) show.textContent = 'Show ' + plural(shown.length);
  $('[data-empty]').hidden = shown.length > 0;
  grid.hidden = !shown.length;
  if (!shown.length) {
    $('[data-empty-text]').textContent = query ? 'We don’t list anything for “' + query + '”' + (filters ? ' with these filters.' : ' yet. We may still be able to find it for you.') : 'Remove a filter to see more jerseys.';
    const ask = $('[data-empty-ask]');
    if (query) ask.href = waLink(new URL(ask.href).pathname.slice(1), "Hi! I'm looking for a jersey I can't find on your website:\n\nTeam or player: " + query);
  }
}
const remember = () => { try { sessionStorage.setItem('last-list', location.href); } catch {} };
function apply() { toURL(); render(); remember(); }

form?.addEventListener('change', apply);
form?.addEventListener('submit', e => e.preventDefault());
sort.addEventListener('change', apply);
function clearAll() { form && $$('input', form).forEach(i => { i.checked = false; }); query = ''; apply(); }
$$('[data-clear]').forEach(b => b.addEventListener('click', clearAll));
fromURL(); render(); remember();
addEventListener('pageshow', remember);
