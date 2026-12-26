// Collections page. With ?slug=<slug> it shows one EXEQRA collection; with no slug it lists every active EXEQRA collection.
import { esc, initials } from './shared.js';
import { $, root, catalog, exeqra, cardHTML } from './ui.js';
import { syncSaved } from './wishlist.js';

const slug = (new URLSearchParams(location.search).get('slug') || '').trim();
const show = state => ['loading', 'index', 'gone', 'failed', 'ready'].forEach(s => { const el = $('[data-state=' + s + ']'); if (el) el.hidden = s !== state; });
const brand = () => $('meta[property="og:site_name"]')?.content || 'Relicz99';
const plural = n => n + (n === 1 ? ' jersey' : ' jerseys');
const members = (products, s) => products.filter(p => p.collections?.some(c => c.slug === s))
  .sort((a, b) => a.collections.find(c => c.slug === s).order - b.collections.find(c => c.slug === s).order || a.displayOrder - b.displayOrder);
const imgTag = (src, sizes, alt = '') => '<img src="' + esc(src) + '" sizes="' + sizes + '" alt="' + esc(alt) + '" loading="lazy" decoding="async">';

function crumbs(items) {
  const ol = $('.crumbs ol');
  if (ol) ol.innerHTML = items.map(([label, href], i) => '<li>' + (i < items.length - 1 ? '<a href="' + root + href + '">' + esc(label) + '</a>' : '<span aria-current="page">' + esc(label) + '</span>') + '</li>').join('');
}

async function drawIndex() {
  show('loading');
  let data;
  try { data = await catalog(); } catch { return show('failed'); }
  const cols = (data.collections || []).filter(c => c.slug);
  document.title = 'Collections | ' + brand();
  $('[data-collection-name]').textContent = 'Collections';
  crumbs([['Home', ''], ['Collections', 'collections/']]);
  $('[data-collection-text]').textContent = cols.length ? 'Curated sets of jerseys, picked in our store catalogue.' : 'No collections are open right now.';
  $('[data-collection-banner]').hidden = true;
  $('[data-collections-index]').innerHTML = cols.map(c => {
    const items = members(data.products, c.slug), cover = c.banner || items[0]?.image || '';
    return '<a class="collection-tile" href="' + root + 'collections/?slug=' + encodeURIComponent(c.slug) + '"><div class="collection-tile-photo">' + (cover ? imgTag(cover, '(min-width:900px) 32vw, (min-width:600px) 48vw, 100vw') : '<div class="no-photo"><span>' + esc(initials(c.name || c.slug)) + '</span></div>') + '</div>' +
      '<div class="collection-tile-text"><h2>' + esc(c.name || c.slug) + '</h2>' + (c.description ? '<p>' + esc(c.description) + '</p>' : '') + '<span class="collection-tile-count">' + plural(items.length) + '</span></div></a>';
  }).join('');
  show('index');
}

async function drawOne() {
  const api = exeqra && await exeqra;
  if (!api || !/^[a-z0-9][a-z0-9_-]{0,99}$/i.test(slug)) return show('gone');
  show('loading');
  let found, data;
  try { found = await api.wholeCollection(slug, { retry: true }); data = await catalog(); } catch { return show('failed'); }
  if (found.notFound) return show('gone');
  const c = found.collection, name = c.collection_name || 'Collection';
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
  const cards = found.records.map(r => data.products.find(x => x.slug === r.data.slug)).filter(Boolean).map(p => cardHTML(p, '(min-width:900px) 25vw, 50vw', true));
  $('[data-collection-count]').textContent = cards.length ? plural(cards.length) : 'No jerseys in this collection yet.';
  $('[data-collection-grid]').innerHTML = cards.join('');
  show('ready');
  syncSaved();
}
const draw = () => slug ? drawOne() : drawIndex();
$('[data-collection-retry]').addEventListener('click', draw);
draw();
