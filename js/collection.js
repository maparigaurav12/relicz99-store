// Collections page. With ?slug=<slug> it shows one EXEQRA collection, 20 jerseys at a time with more loaded on scroll; with no slug it lists every active EXEQRA collection.
import { esc, initials } from './shared.js';
import { $, root, exeqra, cardHTML } from './ui.js';
import { syncSaved } from './wishlist.js';

const slug = (new URLSearchParams(location.search).get('slug') || '').trim();
const show = state => ['loading', 'index', 'gone', 'failed', 'ready'].forEach(s => { const el = $('[data-state=' + s + ']'); if (el) el.hidden = s !== state; });
const brand = () => $('meta[property="og:site_name"]')?.content || 'Relicz99';
const plural = n => n + (n === 1 ? ' jersey' : ' jerseys');
const imgTag = (src, sizes, alt = '') => '<img src="' + esc(src) + '" sizes="' + sizes + '" alt="' + esc(alt) + '" loading="lazy" decoding="async">';
const PAGE = 20;

function crumbs(items) {
  const ol = $('.crumbs ol');
  if (ol) ol.innerHTML = items.map(([label, href], i) => '<li>' + (i < items.length - 1 ? '<a href="' + root + href + '">' + esc(label) + '</a>' : '<span aria-current="page">' + esc(label) + '</span>') + '</li>').join('');
}

async function drawIndex() {
  show('loading');
  const api = exeqra && await exeqra;
  let ctx, counts;
  try {
    if (!api) throw new Error('EXEQRA is not set up');
    ctx = await api.listingContext();
    counts = await Promise.all(ctx.collections.map(c => api.collectionCount(c.id).catch(() => null)));
  } catch { return show('failed'); }
  const cols = ctx.collections.map((c, i) => [c, counts[i]]).filter(([c]) => c.slug);
  document.title = 'Collections | ' + brand();
  $('[data-collection-name]').textContent = 'Collections';
  crumbs([['Home', ''], ['Collections', 'collections/']]);
  $('[data-collection-text]').textContent = cols.length ? 'Curated sets of jerseys, picked in our store catalogue.' : 'No collections are open right now.';
  $('[data-collection-banner]').hidden = true;
  $('[data-collections-index]').innerHTML = cols.map(([c, n]) => {
    const cover = c.banner || '';
    return '<a class="collection-tile" href="' + root + 'collections/?slug=' + encodeURIComponent(c.slug) + '"><div class="collection-tile-photo">' + (cover ? imgTag(cover, '(min-width:900px) 32vw, (min-width:600px) 48vw, 100vw') : '<div class="no-photo"><span>' + esc(initials(c.name || c.slug)) + '</span></div>') + '</div>' +
      '<div class="collection-tile-text"><h2>' + esc(c.name || c.slug) + '</h2>' + (c.description ? '<p>' + esc(c.description) + '</p>' : '') + (n == null ? '' : '<span class="collection-tile-count">' + plural(n) + '</span>') + '</div></a>';
  }).join('');
  show('index');
}

/* One collection, paged */
const grid = $('[data-collection-grid]');
let api = null, page = 0, total = 0, done = false, busy = false, moreFailed = false, seen = new Set(), shownCount = 0;
const more = document.createElement('div');
more.className = 'list-more';
more.dataset.listMore = '';
more.hidden = true;
more.innerHTML = '<p class="list-more-status" role="status" data-more-status></p><button type="button" class="btn btn-line" data-load-more hidden>Load more jerseys</button>';
grid?.after(more);
const moreStatus = $('[data-more-status]', more), loadMore = $('[data-load-more]', more);
loadMore?.addEventListener('click', () => { moreFailed = false; next(); });
const watcher = 'IntersectionObserver' in window ? new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting) && !moreFailed) next(); }, { rootMargin: '600px 0px' }) : null;
if (grid) watcher?.observe(more);
const nearView = () => { const r = more.getBoundingClientRect(); return r.top < innerHeight + 600 && r.bottom > -600; };
function showMore() {
  const waiting = !done && shownCount > 0;
  more.hidden = !waiting && !moreFailed;
  moreStatus.textContent = moreFailed ? 'More jerseys didn’t load.' : busy && page > 0 ? 'Loading more jerseys…' : '';
  more.classList.toggle('is-loading', busy && page > 0 && !moreFailed);
  loadMore.hidden = !moreFailed && !(waiting && (!watcher || !busy));
  loadMore.textContent = moreFailed ? 'Try again' : 'Load more jerseys';
}
async function fetchPage(n) {
  const res = await api.queryCollectionPage(slug, { page: n, limit: PAGE });
  if (res.notFound) return res;
  const fresh = res.products.filter(p => !seen.has(p.slug) && seen.add(p.slug));
  grid.insertAdjacentHTML('beforeend', fresh.map(p => cardHTML(p, '(min-width:900px) 25vw, 50vw', true)).join(''));
  shownCount += fresh.length;
  page = n;
  total = res.total;
  done = res.received < PAGE || n * PAGE >= total;
  $('[data-collection-count]').textContent = total ? plural(total) : 'No jerseys in this collection yet.';
  return res;
}
async function next() {
  if (!page || done || busy || moreFailed) return;
  busy = true;
  showMore();
  try { await fetchPage(page + 1); } catch { moreFailed = true; }
  busy = false;
  syncSaved();
  showMore();
  if (!done && !moreFailed && nearView()) setTimeout(next, 0);
}

async function drawOne() {
  api = exeqra && await exeqra;
  if (!api || !/^[a-z0-9][a-z0-9_-]{0,99}$/i.test(slug)) return show('gone');
  show('loading');
  page = 0; done = false; moreFailed = false; seen = new Set(); shownCount = 0;
  grid.innerHTML = '';
  let first;
  try { first = await fetchPage(1); } catch { return show('failed'); }
  if (first.notFound) return show('gone');
  const c = first.collection, name = c.collection_name || 'Collection';
  document.title = c.meta_title || name + ' | ' + brand();
  $('meta[name=description]').content = c.meta_description || c.description || $('meta[name=description]').content;
  $('[data-collection-name]').textContent = name;
  crumbs([['Home', ''], ['Collections', 'collections/'], [name, '']]);
  $('[data-collection-text]').textContent = c.description || '';
  const banner = api.safeURL(c.banner_image_url);
  if (banner) {
    const img = new Image();
    img.alt = '';
    img.onload = () => { $('[data-collection-banner]').replaceChildren(img); $('[data-collection-banner]').hidden = false; };
    img.src = banner;
  }
  show('ready');
  syncSaved();
  showMore();
  if (!done && nearView()) next();
}
const draw = () => slug ? drawOne() : drawIndex();
$('[data-collection-retry]').addEventListener('click', draw);
draw();
