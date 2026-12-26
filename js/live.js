// Puts EXEQRA's live prices, stock, photos, reviews and picks onto pages the build already made. If EXEQRA doesn't answer, the page stays as built.
import { esc, money, onSale, priceHTML, flagHTML, orderForm, initials } from './shared.js';
import { $, $$, catalog, cardHTML, extraCardHTML } from './ui.js';
import { queryProductDetail, queryMerchandisingRail, queryMoreReviews, toProduct, toMedia, toReview, toReviews, merge } from './exeqra.js';
import { syncSaved } from './wishlist.js';

const slugOf = url => url.split('/').filter(Boolean).pop();

/* Cards already on the page */
export function refreshCard(el, p) {
  if (!p?.live) return;
  $('.card-price', el).innerHTML = priceHTML(p);
  $('.flag', el)?.remove();
  $('.card-photo', el).insertAdjacentHTML('beforeend', flagHTML(p));
  el.classList.toggle('is-out', Boolean(p.soldOut));
  const label = $('.card-order > span', el);
  if (label) label.firstChild.textContent = p.soldOut ? 'View jersey' : 'Order now';
}
async function refreshPage() {
  const cards = $$('.card[data-id]'), prices = $$('[data-price-of]'), lines = $$('[data-prices]');
  if (!cards.length && !prices.length && !lines.length) return;
  const { products, live } = await catalog(), byId = new Map(products.map(p => [p.id, p]));
  cards.forEach(el => refreshCard(el, byId.get(Number(el.dataset.id))));
  prices.forEach(el => { const p = byId.get(Number(el.dataset.priceOf)); if (p?.live) el.textContent = money(p.price); });
  if (live) lines.forEach(el => {
    const all = products.filter(p => !el.dataset.prices || p.category === el.dataset.prices).map(p => p.price), low = Math.min(...all);
    if (all.length) el.textContent = (low === Math.max(...all) ? '' : 'from ') + money(low);
  });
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
  const { product, store } = tools.page, record = await queryProductDetail(slugOf(product.url));
  if (!record) return;
  const before = stockKey(product, store), live = toProduct(record);
  Object.assign(product, merge(product, live)); // the order form already holds this object
  showStock(tools, before);
  showPhotos(record, product.name, tools.bindGallery);
  showReviews(record, live.productId);
}

/* Homepage: best sellers, new and featured jerseys share one rail. A jersey appears once, in the first list that has it. */
async function startPicks(bindRail) {
  const box = $('[data-picks]');
  const answers = await Promise.allSettled(['is_best_seller', 'is_new_arrival', 'is_featured'].map(flag => queryMerchandisingRail(flag, 12)));
  if (!answers.some(a => a.value?.records.length)) return;
  const { products, extra = [], store } = await catalog(), seen = new Set();
  const groups = answers.map((a, i) => [['Best sellers', 'New in', 'Featured'][i], (a.value?.records || []).map(toProduct).filter(p => p.slug && !seen.has(p.slug) && seen.add(p.slug)).map(p => {
    const own = products.find(x => slugOf(x.path) === p.slug), other = extra.find(x => x.slug === p.slug) || p;
    return own ? cardHTML(own, '(min-width:1100px) 23vw, (min-width:700px) 34vw, 66vw', true) : other.price && other.name ? extraCardHTML(other, store) : '';
  }).filter(Boolean)]).filter(([, cards]) => cards.length);
  if (!groups.length) return;
  const rail = $('.rail', box), tabs = $('[data-pick-tabs]', box);
  const show = i => {
    $$('button', tabs).forEach((b, n) => b.setAttribute('aria-pressed', n === i));
    rail.innerHTML = groups[i][1].join('');
    rail.scrollLeft = 0;
    rail.dispatchEvent(new Event('scroll'));
    syncSaved();
  };
  tabs.innerHTML = groups.map(([label]) => '<button type="button">' + label + '</button>').join('');
  $$('button', tabs).forEach((b, i) => b.addEventListener('click', () => show(i)));
  box.hidden = false;
  show(0);
}

export async function start(tools) {
  if (tools.page) await startProduct(tools).catch(() => {});
  if ($('[data-picks]')) startPicks(tools.bindRail).catch(() => {});
  refreshPage().catch(() => {});
}
