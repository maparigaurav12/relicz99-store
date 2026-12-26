// /collections/?slug=…: a curated collection from EXEQRA. Without EXEQRA, or when the collection isn't running, the page says so and points to the shop.
import { $, catalog, exeqra, cardHTML, extraCardHTML } from './ui.js';
import { syncSaved } from './wishlist.js';

const slug = (new URLSearchParams(location.search).get('slug') || '').trim();
const show = state => ['loading', 'gone', 'failed', 'ready'].forEach(s => { $('[data-state=' + s + ']').hidden = s !== state; });

async function draw() {
  const api = exeqra && await exeqra;
  if (!api || !/^[a-z0-9][a-z0-9_-]{0,99}$/i.test(slug)) return show('gone');
  show('loading');
  let found, data;
  try { found = await api.wholeCollection(slug, { retry: true }); data = await catalog(); } catch { return show('failed'); }
  if (found.notFound) return show('gone');
  const c = found.collection, name = c.collection_name || 'Collection';
  document.title = c.meta_title || name + ' | ' + $('meta[property="og:site_name"]').content;
  $('meta[name=description]').content = c.meta_description || c.description || $('meta[name=description]').content;
  $('[data-collection-name]').textContent = $('.crumbs [aria-current]').textContent = name;
  $('[data-collection-text]').textContent = c.description || '';
  const banner = api.safeURL(c.banner_image_url);
  if (banner) {
    const img = new Image();
    img.alt = '';
    img.onload = () => { $('[data-collection-banner]').replaceChildren(img); $('[data-collection-banner]').hidden = false; };
    img.src = banner;
  }
  const cards = found.records.map(api.toProduct).map(p => {
    const own = data.products.find(x => x.path.split('/').at(-2) === p.slug);
    return own ? cardHTML(api.merge(own, own.live ? null : p), '(min-width:900px) 25vw, 50vw', true) : p.name && p.price ? extraCardHTML(p, data.store) : '';
  }).filter(Boolean);
  $('[data-collection-count]').textContent = cards.length ? cards.length + (cards.length === 1 ? ' jersey' : ' jerseys') : 'No jerseys in this collection yet.';
  $('[data-collection-grid]').innerHTML = cards.join('');
  show('ready');
  syncSaved();
}
$('[data-collection-retry]').addEventListener('click', draw);
draw();
