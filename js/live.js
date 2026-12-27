// Draws the jerseys on pages from EXEQRA, the only catalogue. Listing surfaces are built as empty skeletons;
// once the page runs, every jersey list, price and detail comes from EXEQRA. If EXEQRA doesn't answer, the page says so and offers to try again.
import { esc, money, onSale, priceHTML, flagHTML, orderForm, initials } from './shared.js';
import { $, $$, root, catalog, retryCatalog, cardHTML } from './ui.js';
import * as exeqraApi from './exeqra.js';
import { queryProductDetail, queryMoreReviews, toProduct, toMedia, toReview, toReviews, merge } from './exeqra.js';
import { syncSaved } from './wishlist.js';

const slugOf = url => url.split('/').filter(Boolean).pop();
const storeConfig = () => { try { return JSON.parse($('#store').textContent); } catch { return {}; } };

/* Error and loading states */
const errorHTML = what => '<div class="empty catalog-error" data-catalog-error role="alert"><h2>' + esc(what) + ' couldn’t load</h2><p>The jerseys come straight from our store catalogue, which isn’t answering right now. Check your connection and try again.</p><div class="ctas"><button type="button" class="btn" data-catalog-retry>Try again</button></div></div>';
document.addEventListener('click', e => {
  if (!e.target.closest('[data-catalog-retry]')) return;
  retryCatalog().catch(() => {});
  hydrate().catch(() => {});
});

/* Cards already on the page: bring them in line with EXEQRA, or drop the ones EXEQRA no longer lists */
export function refreshCard(el, p) {
  if (!p) return;
  $('.card-price', el).innerHTML = priceHTML(p);
  $('.flag', el)?.remove();
  $('.card-photo', el).insertAdjacentHTML('beforeend', flagHTML(p));
  el.classList.toggle('is-out', Boolean(p.soldOut));
  const label = $('.card-order > span', el);
  if (label) label.firstChild.textContent = p.soldOut ? 'View jersey' : 'Order now';
  const img = $('.card-photo > img:not(.alt)', el);
  if (img && p.image && new URL(img.src, location.href).pathname !== new URL(p.image, location.href).pathname) { img.removeAttribute('srcset'); img.src = p.image; }
  const link = $('h3 a', el);
  if (link && link.textContent !== p.name) link.textContent = p.name;
}

const CARD_SIZES = '(min-width:1000px) 26vw, (min-width:700px) 33vw, 50vw';
function fillGrid(box, items, sizes = CARD_SIZES, order = false) {
  if (!box) return;
  box.innerHTML = items.map(p => cardHTML(p, sizes, order)).join('');
}

/* Homepage */
const arrowIcon = '<svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6"/></svg>';
const cfg = storeConfig();
const sportPages = new Set(cfg.sportPages || []);
// A sport with its own static page keeps it; any category added in EXEQRA later is listed at jerseys/?sport=<slug>.
export const sportHref = slug => root + (sportPages.has(slug) ? slug + '/' : 'jerseys/?sport=' + encodeURIComponent(slug));
const inCategory = (products, cat) => products.filter(p => p.categoryIds.includes(cat.id) || p.category === cat.name || p.sport === cat.name);
const topCategories = categories => categories.filter(c => !c.parent);
const plural = n => n + (n === 1 ? ' jersey' : ' jerseys');
const priceFrom = items => { const a = items.map(p => p.price), lo = Math.min(...a); return (lo === Math.max(...a) ? '' : 'from ') + money(lo); };
// Jerseys in an EXEQRA collection, in the order set on the collection.
export const inCollection = (products, slug) => products.filter(p => p.collections?.some(c => c.slug === slug))
  .sort((a, b) => a.collections.find(c => c.slug === slug).order - b.collections.find(c => c.slug === slug).order || a.displayOrder - b.displayOrder);
const photo = (p, sizes, alt = '') => p.image ? '<img src="' + esc(p.image) + '" sizes="' + sizes + '" alt="' + esc(alt) + '" loading="lazy" decoding="async" data-initials="' + esc(initials(p.name)) + '">' : '<div class="no-photo" role="img" aria-label="' + esc(p.name) + ', photo coming soon"><span>' + esc(initials(p.name)) + '</span></div>';

function hydrateHome(data) {
  const { products, categories, collections = [] } = data;
  // Hero line-up: the first 5 jerseys of EXEQRA's "featured" collection, in its item order.
  const hero = $('.hero .lineup');
  if (hero) {
    const featured = inCollection(products, 'featured');
    const list = (featured.length ? featured : products).slice(0, 5);
    hero.innerHTML = list.map((p, i) => '<a href="' + root + p.path + '" class="n' + i + '">' + (p.image ? '<img src="' + esc(p.image) + '" sizes="' + (i === 2 ? '(min-width:900px) 27vw, (min-width:700px) 42vw, 77vw' : '(min-width:900px) 24vw, (min-width:700px) 37vw, 62vw') + '" alt="' + esc(p.name + ' jersey') + '"' + (i === 2 ? ' fetchpriority="high"' : ' decoding="async"') + ' data-initials="' + esc(initials(p.name)) + '">' : '<div class="no-photo"><span>' + esc(initials(p.name)) + '</span></div>') + '<span>' + esc(p.name) + '</span></a>').join('');
    hero.removeAttribute('aria-busy');
  }
  // Shop by sport: EXEQRA categories in display order, with live counts, lowest prices and category images.
  const sports = $('[data-sports]');
  if (sports) {
    sports.innerHTML = topCategories(categories).map(c => {
      const items = inCategory(products, c), img = c.image || items[0]?.image || '';
      return '<a class="sport ' + esc(c.slug) + '" id="' + esc(c.slug) + '" href="' + esc(sportHref(c.slug)) + '"><div class="sport-text"><h3>' + esc(c.label || c.name) + '</h3><p>' + (items.length ? plural(items.length) + ', ' + priceFrom(items) : 'Coming soon') + '</p></div><div class="sport-photo">' + (img ? '<img src="' + esc(img) + '" sizes="(min-width:700px) 45vw, 100vw" alt="" loading="lazy" decoding="async">' : '') + '</div>' + arrowIcon + '</a>';
    }).join('');
    sports.closest('section').hidden = !sports.children.length;
    sports.removeAttribute('aria-busy');
  }
  // Collection sections: "26/27 club jerseys" grid and "Away days" rail, straight from EXEQRA's collections.
  $$('[data-home-collection]').forEach(section => {
    const slug = section.dataset.homeCollection, col = collections.find(c => c.slug === slug), items = col ? inCollection(products, slug) : [];
    section.removeAttribute('aria-busy');
    if (!items.length) { section.hidden = true; return; }
    section.hidden = false;
    const heading = $('[data-collection-heading]', section);
    if (heading) heading.textContent = col.name || '';
    const more = $('[data-collection-more]', section);
    if (more) { more.href = root + 'collections/?slug=' + encodeURIComponent(slug); more.childNodes[0].textContent = 'See all ' + items.length; more.hidden = false; }
    const grid = $('[data-collection-grid]', section);
    if (grid) grid.innerHTML = items.map((p, i) => cardHTML(p, i ? '(min-width:900px) 24vw, 50vw' : '(min-width:900px) 46vw, 100vw', true)).join('');
    const rail = $('[data-collection-rail]', section);
    if (rail) { rail.innerHTML = items.map(p => cardHTML(p, '(min-width:1100px) 25vw, (min-width:700px) 34vw, 68vw', true)).join(''); rail.setAttribute('aria-label', (col.name || 'Collection') + ' jerseys, scrolls sideways'); rail.dispatchEvent(new Event('scroll')); }
  });
  // One India: the Cricket category's jerseys, labelled by kit.
  const india = $('[data-india]');
  if (india) {
    const cricket = categories.find(c => c.slug === 'cricket' || /^cricket$/i.test(c.name));
    const items = cricket ? inCategory(products, cricket) : [];
    india.removeAttribute('aria-busy');
    india.hidden = !items.length;
    if (items.length) {
      $('#india-title', india).textContent = 'One India, ' + ({ 2: 'two', 3: 'three', 4: 'four', 5: 'five' }[items.length] || 'every') + (items.length > 1 && items.length < 6 ? ' formats' : ' format' + (items.length > 1 ? 's' : ''));
      $('[data-india-list]', india).innerHTML = items.map(p => '<li><a href="' + root + p.path + '"><span>' + esc(p.kit || p.name) + '</span><span>' + money(p.price) + '</span>' + arrowIcon + '</a></li>').join('');
      const back = items.findIndex(p => /^test$/i.test(p.kit)) >= 0 ? items.findIndex(p => /^test$/i.test(p.kit)) : 0;
      $('[data-india-photos]', india).innerHTML = items.map((p, i) => '<a class="' + (i === back && items.length > 1 ? 'back' : 'front') + '" href="' + root + p.path + '" tabindex="-1">' + photo(p, '(min-width:900px) 32vw, 60vw', p.name + ' jersey') + '</a>').join('');
    }
  }
  // Find your team: distinct team names from EXEQRA products.
  const teamsBox = $('[data-teams]');
  if (teamsBox) {
    const teams = teamList(products);
    teamsBox.innerHTML = teams.map((t, i) => '<li><a href="' + esc(teamHref(t)) + '" data-team-photo="' + i + '">' + esc(t.name) + '</a></li>').join('');
    const pics = $('[data-team-photos]');
    if (pics) pics.innerHTML = teams.map((t, i) => '<div data-photo="' + i + '"' + (i ? '' : ' class="on"') + '>' + photo(t.items[0], '34vw') + '</div>').join('');
    teamsBox.closest('section').hidden = !teams.length;
    teamsBox.closest('section').removeAttribute('aria-busy');
  }
  // Prices quoted in sentences.
  $$('[data-prices]').forEach(el => {
    const all = products.filter(p => !el.dataset.prices || p.category === el.dataset.prices).map(p => p.price);
    if (all.length) { const lo = Math.min(...all); el.textContent = (lo === Math.max(...all) ? '' : 'from ') + money(lo); }
  });
}

/* Mobile menu: the same primary navigation as the header. Formula 1 keeps its page, but isn't a primary link; Matchday Specials is. */
const MENU_SPORTS = ['football', 'cricket'];
function primaryMenu(counted, total) {
  const sports = MENU_SPORTS.map(slug => counted.find(([c]) => c.slug === slug)).filter(Boolean).map(([c, n]) => [sportHref(c.slug), c.label || c.name, n]);
  return [...sports, [root + 'matchday-specials/', 'Matchday Specials', null, 'nav-matchday'], [root + 'jerseys/', 'All Jerseys', total], [root + 'collections/', 'Collections', null]];
}

/* Teams, menu counts and collection links, on every page */
export function teamList(products) {
  const names = [...new Set(products.map(p => p.team).filter(Boolean))];
  return names.map(name => ({ name, items: products.filter(p => p.team === name) }));
}
const teamHref = t => root + (t.items.length === 1 ? t.items[0].path : 'jerseys/?team=' + encodeURIComponent(t.name));
// Team chips (search and menu) always open the listing filtered to that team, even when the team has only one jersey.
const teamChipHref = t => root + 'jerseys/?team=' + encodeURIComponent(t.name);
function hydrateShared(data) {
  const { products, categories, collections = [] } = data;
  const chips = teamList(products).map(t => '<a class="chip" href="' + esc(teamChipHref(t)) + '">' + esc(t.name) + '</a>').join('');
  $$('[data-team-chips]').forEach(box => { box.innerHTML = chips; box.removeAttribute('aria-busy'); box.closest('div:not(.chips)')?.toggleAttribute?.('hidden', false); });
  // Mobile menu: sports from EXEQRA categories, with live counts.
  const menu = $('#menu nav[aria-label="Mobile"]');
  if (menu) {
    const here = location.pathname;
    const rows = primaryMenu(topCategories(categories).map(c => [c, inCategory(products, c).length]), products.length);
    menu.innerHTML = rows.map(([href, label, n, cls]) => '<a href="' + esc(href) + '"' + (cls ? ' class="' + cls + '"' : '') + (new URL(href, location.href).pathname === here ? ' aria-current="page"' : '') + '>' + esc(label) + (n == null ? '' : '<span>' + n + '<span class="sr"> jerseys</span></span>') + '</a>').join('');
  }
  // Footer: the live EXEQRA collections.
  $$('[data-foot-collections]').forEach(box => {
    box.innerHTML = collections.filter(c => c.slug).map(c => '<a href="' + root + 'collections/?slug=' + encodeURIComponent(c.slug) + '">' + esc(c.name || c.slug) + '</a>').join('');
    box.hidden = !box.children.length;
  });
}

/* Homepage picks: best sellers, new and featured jerseys share one rail, straight from the EXEQRA catalogue. */
function startPicks(data, bindRail) {
  const box = $('[data-picks]');
  if (!box) return;
  const seen = new Set();
  const groups = [['Best sellers', 'bestSeller'], ['New in', 'newArrival'], ['Featured', 'featured']].map(([label, flag]) => [label, data.products.filter(p => p.flags?.[flag] && !seen.has(p.slug) && seen.add(p.slug))]).filter(([, items]) => items.length);
  if (!groups.length) { box.hidden = true; return; }
  const rail = $('.rail', box), tabs = $('[data-pick-tabs]', box);
  const show = i => {
    $$('button', tabs).forEach((b, n) => b.setAttribute('aria-pressed', n === i));
    rail.innerHTML = groups[i][1].map(p => cardHTML(p, '(min-width:1100px) 23vw, (min-width:700px) 34vw, 66vw', true)).join('');
    rail.scrollLeft = 0;
    rail.dispatchEvent(new Event('scroll'));
    syncSaved();
  };
  tabs.innerHTML = groups.map(([label]) => '<button type="button">' + label + '</button>').join('');
  $$('button', tabs).forEach((b, i) => b.addEventListener('click', () => show(i)));
  box.hidden = false;
  show(0);
  bindRail?.($('.rail', box));
}

/* Other cards on a page (related jerseys, "more from"): refresh from EXEQRA and drop jerseys it no longer lists. */
function refreshLooseCards(data) {
  const byId = new Map(data.products.map(p => [p.id, p]));
  $$('.card[data-id]').forEach(el => {
    if (el.closest('[data-grid]')) return; // listing pages redraw their own grid
    const p = byId.get(Number(el.dataset.id));
    if (!p) { el.remove(); return; }
    refreshCard(el, p);
  });
  $$('[data-price-of]').forEach(el => { const p = byId.get(Number(el.dataset.priceOf)); if (p) el.textContent = money(p.price); else el.closest('a')?.remove(); });
}

function showPageError() {
  const related = $('[data-related]');
  if (related) { related.hidden = true; related.removeAttribute('aria-busy'); }
  const spots = [$('[data-grid]'), ...$$('[data-home-collection] [data-collection-grid], [data-home-collection] [data-collection-rail]')].filter(Boolean);
  for (const spot of spots) {
    spot.innerHTML = '';
    if (!spot.parentElement.querySelector('[data-catalog-error]')) spot.insertAdjacentHTML('beforebegin', errorHTML('Jerseys'));
    spot.hidden = true;
  }
  $('[data-picks]') && ($('[data-picks]').hidden = true);
  if (!spots.length && $('.pdp .buy')) {
    const buy = $('.pdp .buy');
    if (!buy.querySelector('[data-catalog-error]')) buy.insertAdjacentHTML('afterbegin', errorHTML('This jersey’s current details'));
  }
}
function clearPageError() {
  $$('[data-catalog-error]').forEach(el => el.remove());
  [$('[data-grid]'), ...$$('[data-home-collection] [data-collection-grid], [data-home-collection] [data-collection-rail]')].filter(Boolean).forEach(el => { el.hidden = false; });
  $$('[data-home-collection]').forEach(el => { el.hidden = false; });
}

let tools = {};
export async function hydrate() {
  clearPageError();
  let data;
  try { data = await catalog(); } catch { showPageError(); return; }
  if ($('.hero .lineup')) hydrateHome(data);
  if ($('[data-picks]')) startPicks(data, tools.bindRail);
  hydrateShared(data);
  refreshLooseCards(data);
  showRelated(data);
  syncSaved();
  document.dispatchEvent(new CustomEvent('catalog', { detail: data }));
}

/* Product page */
const stockKey = (p, store) => JSON.stringify([p.sizes || store.sizes, Boolean(p.soldOut), p.soldOutSizes || [], p.lowSizes || []]);

function showStock(tools, before) {
  const { page: { product, store } } = tools, price = $('.buy-price');
  price.innerHTML = priceHTML(product);
  $('.stock')?.remove();
  if (!product.soldOut && product.stockStatus) price.insertAdjacentHTML('afterend', '<p class="stock">' + (product.stockStatus === 'low_stock' ? 'Low stock' : 'In stock') + '</p>');
  const sticky = $('[data-sticky] strong');
  if (sticky) { sticky.textContent = money(product.price); sticky.removeAttribute('aria-busy'); }
  price.removeAttribute('aria-busy');
  product.awaitingLive = false;
  const ld = $$('script[type="application/ld+json"]').find(s => s.textContent.includes('"@type":"Product"'));
  if (ld) {
    const data = JSON.parse(ld.textContent);
    data.offers.price = String(product.price);
    if (product.stockStatus) data.offers.availability = 'https://schema.org/' + { in_stock: 'InStock', low_stock: 'LimitedAvailability', out_of_stock: 'OutOfStock' }[product.stockStatus];
    ld.textContent = JSON.stringify(data);
  }
  if (stockKey(product, store) === before) return document.dispatchEvent(new CustomEvent('saved')); // same sizes: the form only needs new totals

  // Different stock: draw the form again and put back what the shopper had already filled in.
  const old = $('.buy .order'), form = old.matches('form') ? old : null, focus = document.activeElement, held = focus && old.contains(focus) ? { id: focus.id, size: focus.name === 'size' && focus.value } : null;
  const had = form && { size: form.elements.size.value, quantity: form.elements.quantity.value, name: form.elements.name.value, pincode: form.elements.pincode.value, open: $('.extra', form).open };
  tools.unbindPageOrder?.();
  $('.buy .notify-box')?.remove();
  old.insertAdjacentHTML('afterend', orderForm(product, store, 'o'));
  old.remove();
  const next = $('.buy form.order');
  if (next) {
    if (had) {
      for (const k of ['quantity', 'name', 'pincode']) next.elements[k].value = had[k];
      $('.extra', next).open = had.open;
      const same = $$('input[name=size]', next).find(i => i.value === had.size);
      if (same && !same.disabled) same.checked = true;
      else if (had.size) $('[data-error=size]', next).textContent = 'Size ' + had.size + ' has just sold out. Select another size.';
    }
    tools.bindPageOrder(next, product, store);
  } else $('[data-sticky]')?.remove();
  tools.bindNotify($('.buy [data-notify]'), product, store);
  if (held) (held.size ? $$('.buy input[name=size]').find(i => i.value === held.size && !i.disabled) : held.id && document.getElementById(held.id))?.focus({ preventScroll: true });
  syncSaved();
}

function showPhotos(record, name, bindGallery) {
  const gallery = $('.gallery');
  if (!gallery) return;
  const media = toMedia(record).filter(m => !m.video && m.src);
  if (!media.length) return; // EXEQRA has no photos for this jersey: keep the ones the page was built with
  const ordered = [...media.filter(m => m.primary), ...media.filter(m => !m.primary)];
  gallery.innerHTML = ordered.map((m, i) => '<button type="button" class="shot" data-zoom="' + esc(m.src) + '" data-zoom-alt="' + esc(m.alt || name + ' jersey') + '" aria-label="Zoom photo ' + (i + 1) + ' of ' + ordered.length + '"><img src="' + esc(m.src) + '" alt="' + esc(m.alt || name + ' jersey' + (i ? ', photo ' + (i + 1) : '')) + '"' + (i ? ' loading="lazy"' : '') + ' decoding="async" data-initials="' + esc(initials(name)) + '"></button>').join('');
  $('.thumbs')?.remove();
  const many = ordered.length > 1;
  gallery.classList.toggle('many', many);
  gallery.classList.toggle('strip', many);
  if (many) {
    Object.assign(gallery.dataset, { gallery: '' });
    for (const [k, v] of [['tabindex', 0], ['role', 'region'], ['aria-label', 'Photos']]) gallery.setAttribute(k, v);
    gallery.insertAdjacentHTML('afterend', '<div class="thumbs strip">' + ordered.map((m, i) => '<button type="button" data-thumb="' + i + '"' + (i ? '' : ' aria-current="true"') + ' aria-label="Show photo ' + (i + 1) + '"><img src="' + esc(m.thumb || m.src) + '" alt="" loading="lazy" decoding="async"></button>').join('') + '</div>');
  } else {
    delete gallery.dataset.gallery;
    for (const k of ['tabindex', 'role', 'aria-label']) gallery.removeAttribute(k);
  }
  gallery.scrollLeft = 0;
  bindGallery?.();
}

/* Reviews: only published ones reach this page, and with none the section stays hidden */
const STAR = 'M12 2.6l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.6l-5.9 3.2 1.2-6.6L2.5 9.6l6.6-.9z';
const five = '<svg viewBox="0 0 120 24" aria-hidden="true">' + [0, 24, 48, 72, 96].map(x => '<path transform="translate(' + x + ')" d="' + STAR + '"/>').join('') + '</svg>';
const stars = n => '<span class="stars" role="img" aria-label="' + n + ' out of 5 stars">' + five + '<span style="width:' + n * 20 + '%">' + five + '</span></span>';
const day = at => { const d = new Date(at); return at && !Number.isNaN(+d) ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : ''; };
const lines = text => esc(text).replace(/\n+/g, '<br>');
function reviewHTML(r) {
  const by = r.name || 'Relicz99 customer', facts = [r.size && 'Bought size ' + r.size, r.fit && 'Fit ' + r.fit + '/5', r.quality && 'Quality ' + r.quality + '/5'].filter(Boolean);
  return '<li class="review"><div class="review-by">' + stars(r.rating) + '<p><strong>' + esc(by) + '</strong>' + (r.verified ? '<span class="verified">Verified buyer</span>' : '') + '</p>' + (day(r.at) ? '<p class="review-day">' + esc(day(r.at)) + '</p>' : '') + '</div>' +
    '<div class="review-text">' + (r.title ? '<h3>' + esc(r.title) + '</h3>' : '') + (r.text ? '<p>' + lines(r.text) + '</p>' : '') + (facts.length ? '<ul class="pills">' + facts.map(f => '<li>' + esc(f) + '</li>').join('') + '</ul>' : '') +
    (r.media.length ? '<div class="review-photos">' + r.media.map((m, i) => { const label = m.alt || 'Photo ' + (i + 1) + ' from ' + by; return m.video ? '<a href="' + esc(m.src) + '" target="_blank" rel="noopener">' + (m.thumb ? '<img src="' + esc(m.thumb) + '" alt="" loading="lazy" data-drop>' : '') + '<span>Play video</span></a>' : '<button type="button" data-zoom="' + esc(m.src) + '" data-zoom-alt="' + esc(label) + '" aria-label="Enlarge: ' + esc(label) + '"><img src="' + esc(m.thumb || m.src) + '" alt="" loading="lazy" data-drop></button>'; }).join('') + '</div>' : '') +
    (r.reply ? '<div class="reply"><p><strong>Reply from Relicz99</strong>' + (day(r.repliedAt) ? ' <span>' + esc(day(r.repliedAt)) + '</span>' : '') + '</p><p>' + lines(r.reply) + '</p></div>' : '') + '</div></li>';
}
function showReviews(record, productId) {
  const box = $('[data-reviews]'), { list, total } = toReviews(record);
  if (!list.length) return;
  let page = 1;
  const draw = () => {
    const average = list.reduce((sum, r) => sum + r.rating, 0) / list.length, shown = average.toFixed(1), n = total + (total === 1 ? ' review' : ' reviews');
    $('[data-review-sum]', box).innerHTML = '<p class="review-score">' + shown + '</p>' + stars(shown) + '<p>' + (total > list.length ? 'From the ' + list.length + ' newest of ' + n : n) + '</p>';
    $('[data-review-more]', box).hidden = total <= list.length;
  };
  const items = $('[data-review-list]', box);
  items.innerHTML = list.map(reviewHTML).join('');
  draw();
  box.hidden = false;
  $('[data-review-more]', box).addEventListener('click', async e => {
    const button = e.currentTarget, note = $('[data-review-error]', box), at = list.length;
    button.disabled = true;
    note.textContent = '';
    try {
      const more = (await queryMoreReviews(productId, page + 1)).records.map(toReview).filter(r => r.rating);
      page++;
      list.push(...more);
      items.insertAdjacentHTML('beforeend', more.map(reviewHTML).join(''));
      draw();
      if (!more.length) button.hidden = true;
      const first = items.children[at];
      if (first) { first.tabIndex = -1; first.focus({ preventScroll: true }); }
    } catch { note.textContent = 'More reviews couldn’t load. Try again.'; }
    button.disabled = false;
  });
}
document.addEventListener('error', e => { if (e.target.matches?.('img[data-drop]')) e.target.closest('button,a').remove(); }, true); // a missing photo takes its button with it

async function startProduct(tools) {
  const { product, store } = tools.page, slug = slugOf(product.url);
  let record;
  try { record = await queryProductDetail(slug); } catch { return; } // the page-wide error state is shown by hydrate()
  const buy = $('.pdp .buy');
  if (!record) { // EXEQRA no longer lists this jersey
    product.awaitingLive = false;
    product.soldOut = true;
    const price = $('.buy-price');
    if (price) { price.innerHTML = ''; price.removeAttribute('aria-busy'); }
    buy?.querySelector('.order')?.remove();
    if (buy && !buy.querySelector('[data-gone]')) $('.buy-price', buy)?.insertAdjacentHTML('afterend', '<p class="sold-note" data-gone>This jersey isn’t listed right now. <a href="' + root + 'jerseys/">See every jersey</a>.</p>');
    $('[data-sticky]')?.remove();
    return;
  }
  const before = stockKey(product, store), live = toProduct(record);
  Object.assign(product, merge(product, live)); // the order form already holds this object
  const d = record.data;
  if (d.product_name && $('.buy h1')) $('.buy h1').textContent = d.product_name;
  if (d.jersey_version) { product.version = String(d.jersey_version).toLowerCase().split('_').map(w => w[0].toUpperCase() + w.slice(1)).join(' '); const tag = $('.version-tag'); if (tag) tag.textContent = product.version; }
  const team = $('.buy-team');
  if (team && d.team_name) team.textContent = [d.team_name, d.kit && (d.sport === 'Cricket' ? d.kit : d.kit + ' kit'), d.season && 'Season ' + d.season].filter(Boolean).join(', ');
  const about = $('.facts p');
  if (about && d.description && $('.facts h2')?.textContent === 'The jersey') about.textContent = d.description;
  showStock(tools, before);
  showPhotos(record, product.name, tools.bindGallery);
  showReviews(record, live.productId);
  document.title = document.title.replace(/^.+?(?= jersey| \|)/, product.name);
}


/* Related jerseys and "More from <team>" on a product page, drawn from the EXEQRA catalogue. */
function showRelated(data) {
  const page = tools.page;
  if (!page) return;
  const slug = slugOf(page.product.url);
  const me = data.products.find(p => p.slug === slug);
  const section = $('[data-related]');
  if (section) {
    const pool = data.products.filter(p => p.slug !== slug && p.hasPage !== false);
    const related = me ? [...pool.filter(p => p.category === me.category && p.team !== me.team), ...pool.filter(p => p.category !== me.category || p.team === me.team)].slice(0, 4) : pool.slice(0, 4);
    const siblings = me ? data.products.filter(p => p.team && p.team === me.team && p.slug !== slug) : [];
    $('h2', section).textContent = siblings.length ? 'More jerseys' : 'You might also like';
    $('.grid', section).innerHTML = related.map(p => cardHTML(p, '(min-width:900px) 25vw, 50vw')).join('');
    section.hidden = !related.length;
    section.removeAttribute('aria-busy');
  }
  const others = $('[data-others]');
  if (others) {
    const siblings = me ? data.products.filter(p => p.team && p.team === me.team && p.slug !== slug && p.hasPage !== false) : [];
    $('[data-others-title]', others).textContent = me ? 'More from ' + me.team : '';
    $('div', others).innerHTML = siblings.map(p => '<a href="' + root + p.path + '">' + photo(p, '72px') + '<span>' + esc(p.name) + '<small>' + money(p.price) + '</small></span></a>').join('');
    others.hidden = !siblings.length;
  }
}


/* Listing and collection pages read their jerseys 20 at a time themselves, so the shared parts (team chips, menu counts,
   footer collections) come from light requests here instead of the whole catalogue with photos. */
async function hydratePaged(api) {
  const listing = Boolean($('script[src*="js/listing.js"]'));
  let ctx, facets;
  try {
    [ctx, facets] = await Promise.all([api.listingContext(), api.listingFacets({})]);
  } catch {
    if (listing) return; // listing.js shows its own error and Try again
    return;
  }
  const { categories, collections } = ctx, products = facets.products;
  const chips = teamList(products).map(t => '<a class="chip" href="' + esc(teamChipHref(t)) + '">' + esc(t.name) + '</a>').join('');
  $$('[data-team-chips]').forEach(box => { box.innerHTML = chips; box.removeAttribute('aria-busy'); });
  const menu = $('#menu nav[aria-label="Mobile"]');
  if (menu) {
    const here = location.pathname, tops = topCategories(categories);
    const counts = await Promise.all(tops.map(c => api.countListing({ sport: c.name }).catch(() => null)));
    const rows = primaryMenu(tops.map((c, i) => [c, counts[i]]), facets.total);
    menu.innerHTML = rows.map(([href, label, n, cls]) => '<a href="' + esc(href) + '"' + (cls ? ' class="' + cls + '"' : '') + (new URL(href, location.href).pathname === here ? ' aria-current="page"' : '') + '>' + esc(label) + (n == null ? '' : '<span>' + n + '<span class="sr"> jerseys</span></span>') + '</a>').join('');
  }
  $$('[data-foot-collections]').forEach(box => {
    box.innerHTML = collections.filter(c => c.slug).map(c => '<a href="' + root + 'collections/?slug=' + encodeURIComponent(c.slug) + '">' + esc(c.name || c.slug) + '</a>').join('');
    box.hidden = !box.children.length;
  });
}

export async function start(t) {
  tools = t || {};
  if ($('script[src*="js/listing.js"], script[src*="js/collection.js"]')) return hydratePaged(exeqraApi);
  if (tools.page) await startProduct(tools).catch(() => {});
  if (tools.page) import('./matchday.js').catch(() => {}); // matchday offer on the jersey page, once the live price is in
  await hydrate();
  if (tools.page?.product?.awaitingLive) { // EXEQRA didn't answer: don't leave the price placeholder or let a stale price be ordered
    tools.page.product.awaitingLive = false;
    tools.page.product.priceUnavailable = true;
    $$('.buy-price .skel-buy-price, [data-sticky] .skel-buy-price').forEach(el => el.closest('.buy-price, strong').removeAttribute('aria-busy'));
    $('.buy-price .skel-buy-price')?.remove();
    $('[data-sticky] .skel-buy-price')?.remove();
  }
}
