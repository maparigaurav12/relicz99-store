// Draws the jerseys on pages from EXEQRA, the only catalogue. The pages are built with a copy for search engines and link previews;
// once the page runs, every jersey list, price and detail comes from EXEQRA. If EXEQRA doesn't answer, the page says so and offers to try again.
import { esc, money, onSale, priceHTML, flagHTML, orderForm, initials } from './shared.js';
import { $, $$, root, catalog, retryCatalog, cardHTML } from './ui.js';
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
function hydrateHome(data) {
  const { products, categories } = data, cfg = storeConfig();
  const bySlug = new Map(products.map(p => [p.slug, p]));
  // Hero line-up: the jerseys picked in the settings, else the first ones EXEQRA lists.
  const hero = $('.hero .lineup');
  if (hero) {
    const picked = (cfg.hero || []).map(slug => bySlug.get(slug)).filter(Boolean);
    const list = picked.length ? picked : products.slice(0, 5);
    $$('a', hero).forEach((a, i) => {
      const p = list[i];
      if (!p) { a.hidden = true; return; }
      a.hidden = false; a.href = root + p.path;
      const img = $('img', a); if (img && p.image) { img.removeAttribute('srcset'); img.src = p.image; img.alt = p.name + ' jersey'; }
      const span = $('span', a); if (span) span.textContent = p.name;
    });
  }
  // Shop by sport: counts and prices from EXEQRA.
  $$('.sports .sport').forEach(a => {
    const slug = a.getAttribute('href').replace(/\/$/, '').split('/').pop();
    const cat = categories.find(c => c.slug === slug);
    const items = products.filter(p => cat ? p.categoryIds.includes(cat.id) || p.category === cat.name : p.category.toLowerCase().replace(/\s+/g, '-') === slug);
    const text = $('.sport-text p', a);
    if (text && items.length) { const prices = items.map(p => p.price), lo = Math.min(...prices); text.textContent = items.length + (items.length === 1 ? ' jersey, ' : ' jerseys, ') + (lo === Math.max(...prices) ? '' : 'from ') + money(lo); }
    if (cat?.label) $('.sport-text h3', a).textContent = cat.label;
  });
  const football = products.filter(p => p.category === 'Football');
  const season = $('.season .grid');
  if (season) {
    const items = football.filter(p => p.kit !== (cfg.awayRail || 'Away')).slice(0, season.children.length || 5);
    if (items.length) fillGrid(season, items, '(min-width:900px) 24vw, 50vw', true);
    const more = $('.season .more'); if (more) more.childNodes[0].textContent = 'See all ' + football.length;
  }
  const away = $('.away .rail');
  if (away) {
    const items = products.filter(p => p.kit === (cfg.awayRail || 'Away'));
    if (items.length) fillGrid(away, items, '(min-width:1100px) 25vw, (min-width:700px) 34vw, 68vw', true);
  }
  // Prices quoted in sentences.
  $$('[data-prices]').forEach(el => {
    const all = products.filter(p => !el.dataset.prices || p.category === el.dataset.prices).map(p => p.price);
    if (all.length) { const lo = Math.min(...all); el.textContent = (lo === Math.max(...all) ? '' : 'from ') + money(lo); }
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
  bindRail?.();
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
  const spots = [$('[data-grid]'), $('.season .grid'), $('.away .rail')].filter(Boolean);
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
  [$('[data-grid]'), $('.season .grid'), $('.away .rail')].filter(Boolean).forEach(el => { el.hidden = false; });
}

let tools = {};
export async function hydrate() {
  clearPageError();
  let data;
  try { data = await catalog(); } catch { showPageError(); return; }
  if ($('.hero .lineup')) hydrateHome(data);
  if ($('[data-picks]')) startPicks(data, tools.bindRail);
  refreshLooseCards(data);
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
  if (sticky) sticky.textContent = money(product.price);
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
  const gallery = $('.gallery'), own = $$('.shot', gallery), hasPhoto = Boolean($('.shot img', gallery));
  // The shop's own studio photo stays first. EXEQRA's media for these jerseys are the same studio cutouts and the photo each
  // page already opens when zoomed, so a photo the gallery already shows or zooms to is not added again.
  const file = url => { try { return new URL(url, location.href).pathname.split('/').pop(); } catch { return ''; } };
  const shown = new Set(own.flatMap(s => [s.dataset.zoom, $('img', s)?.getAttribute('src'), ...($('img', s)?.getAttribute('srcset') || '').split(',').map(x => x.trim().split(/\s+/)[0])]).filter(Boolean).map(file));
  const media = toMedia(record).filter(m => !m.video && !(hasPhoto && m.primary) && !shown.has(file(m.src))).slice(0, 8 - own.length);
  if (!media.length) return;
  if (!hasPhoto) own.forEach(s => s.remove());
  gallery.insertAdjacentHTML('beforeend', media.map(m => '<button type="button" class="shot" data-zoom="' + esc(m.src) + '" data-zoom-alt="' + esc(m.alt || name) + '"><img src="' + esc(m.src) + '" alt="' + esc(m.alt || name + ' jersey') + '" loading="lazy" decoding="async" data-initials="' + esc(initials(name)) + '"></button>').join(''));
  const shots = $$('.shot', gallery);
  shots.forEach((s, i) => s.setAttribute('aria-label', 'Zoom photo ' + (i + 1) + ' of ' + shots.length));
  if (shots.length < 2) return;
  gallery.classList.add('many', 'strip');
  Object.assign(gallery.dataset, { gallery: '' });
  for (const [k, v] of [['tabindex', 0], ['role', 'region'], ['aria-label', 'Photos']]) gallery.setAttribute(k, v);
  $('.thumbs')?.remove();
  gallery.insertAdjacentHTML('afterend', '<div class="thumbs strip">' + shots.map((s, i) => '<button type="button" data-thumb="' + i + '"' + (i ? '' : ' aria-current="true"') + ' aria-label="Show photo ' + (i + 1) + '"><img src="' + esc(media[i - (hasPhoto ? own.length : 0)]?.thumb || $('img', s)?.src || '') + '" alt=""></button>').join('') + '</div>');
  bindGallery();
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


export async function start(t) {
  tools = t || {};
  if (tools.page) await startProduct(tools).catch(() => {});
  await hydrate();
}
