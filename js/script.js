import { esc, money, priceOf, priceHTML, waLink, requestMessage, requestLabel, restockMessage, orderMessage, orderForm, initials } from './shared.js';
import { $, $$, root, catalog, exeqra, openDialog, setError, contactError, cardHTML, photoHTML } from './ui.js';
import { capture } from './attribution.js';
import { addToBag, addLinkCode, bag, codes, dealFor, enquiryItem, loadCoupons, noteEnquiry, recordWhatsAppEnquiry, renderBag, syncBag } from './cart.js';
import { noteViewed, renderSaved, syncSaved, viewed } from './wishlist.js';
import * as analytics from './analytics.js';

const calm = matchMedia('(prefers-reduced-motion:reduce)');

/* What this browser remembers: bag, saved jerseys, and the link that brought someone here */
const linkCode = capture();
if (linkCode) addLinkCode(linkCode);
syncBag();
syncSaved();

/* Broken photos fall back to the jersey's initials */
function photoFailed(img) {
  if (img.classList.contains('alt')) return img.remove();
  const box = document.createElement('div');
  box.className = 'no-photo';
  if (img.alt) { box.setAttribute('role', 'img'); box.setAttribute('aria-label', img.alt + ' (photo unavailable)'); }
  box.innerHTML = '<span>' + esc(img.dataset.initials) + '</span>';
  img.closest('.shot')?.setAttribute('disabled', '');
  img.replaceWith(box);
}
document.addEventListener('error', e => { if (e.target.matches?.('img[data-initials]')) photoFailed(e.target); }, true);
$$('img[data-initials]').forEach(img => { if (img.complete && img.currentSrc && !img.naturalWidth) photoFailed(img); });

/* Dialogs */
document.addEventListener('click', e => {
  const opener = e.target.closest('[data-open]');
  if (opener) {
    e.preventDefault();
    const from = opener.closest('dialog');
    if (from && from.id !== opener.dataset.open) from.close();
    if (opener.dataset.open === 'cart') renderBag();
    if (opener.dataset.open === 'wishlist') renderSaved();
    openDialog(document.getElementById(opener.dataset.open));
    if (opener.dataset.open === 'search') startSearch();
  }
  if (e.target.closest('[data-size-guide]')) openDialog($('#size-guide'));
  if (e.target.closest('[data-versions]')) openDialog($('#versions'));
  const jump = e.target.closest('[data-scroll]');
  if (jump) {
    e.preventDefault();
    const target = $(jump.hash);
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' });
    history.replaceState(history.state, '', jump.hash);
  }
  if (e.target.closest('[data-close]') || (e.target.matches('dialog') && !e.target.matches('#filters'))) e.target.closest('dialog')?.close();
});

document.addEventListener('click', e => { // a link inside the menu or search closes it, even when it stays on this page
  if (e.target.closest('.sheet a[href]:not([target])')) e.target.closest('dialog').close();
});

/* Header: slides away while reading down on small screens and returns on the way up */
const small = matchMedia('(max-width:999px)');
let lastY = scrollY;
addEventListener('scroll', () => {
  const y = scrollY, page = document.documentElement.classList;
  page.toggle('scrolled', y > 8);
  if (!small.matches || y < 480) page.remove('nav-up');
  else if (Math.abs(y - lastY) > 6) page.toggle('nav-up', y > lastY);
  if (Math.abs(y - lastY) > 6) lastY = y;
}, { passive: true });

/* Sections fade up as they scroll into view. Only things below the first screen are ever hidden. */
if (!calm.matches && 'IntersectionObserver' in window) {
  const seen = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => {
    if (!isIntersecting) return;
    seen.unobserve(target);
    target.classList.remove('below');
    target.addEventListener('transitionend', () => { target.classList.remove('rise'); target.style.removeProperty('--wait'); }, { once: true });
  }), { rootMargin: '0px 0px -6% 0px' });
  const fold = innerHeight;
  const parts = $$('.block > .big, .head, .sport, .rail, .grid .card, .built h2, .built-photo, .built-text, .compare-text, .versus-col, .india-text, .india-photos a, .away-text, .teams-list, .how li, .slip, .ask > *').map(el => [el, el.getBoundingClientRect()]);
  parts.filter(([, r]) => r.height && r.top > fold).forEach(([el, r]) => {
    el.style.setProperty('--wait', Math.round(r.left / innerWidth * 160) + 'ms');
    el.classList.add('rise', 'below');
    seen.observe(el);
  });
}

/* Sideways strips: arrow buttons for mouse users */
function bindRail(rail) {
  const buttons = $$('[data-rail]', rail.closest('section'));
  const sync = () => buttons.forEach(b => { b.disabled = b.dataset.rail < 0 ? rail.scrollLeft < 8 : rail.scrollLeft > rail.scrollWidth - rail.clientWidth - 8; });
  buttons.forEach(b => b.addEventListener('click', () => rail.scrollBy({ left: b.dataset.rail * rail.clientWidth * .75, behavior: calm.matches ? 'auto' : 'smooth' })));
  rail.addEventListener('scroll', sync, { passive: true });
  sync();
}
$$('.rail').forEach(bindRail);

/* Search */
const input = $('#q'), results = $('[data-search-results]'), status = $('[data-search-status]'), teamChips = $('[data-search-teams]'), searchAsk = $('[data-search-ask]');
function startSearch() { input.focus(); renderSearch(); }
/* Live search: every query is asked of EXEQRA's products view (q), debounced, and a newer query cancels the one before it,
   so a slow older answer never replaces the results for what is typed now. Nothing is filtered from a stored catalogue. */
const SEARCH_DELAY = 200, SEARCH_SHOW = 6;
let searchTimer, searchRun = 0, searchAbort;
function renderSearch() {
  const q = input.value.trim();
  clearTimeout(searchTimer);
  searchAbort?.abort();
  const mine = ++searchRun;
  teamChips.hidden = Boolean(q);
  searchAsk.textContent = requestLabel(q);
  searchAsk.href = waLink(new URL(searchAsk.href).pathname.slice(1), requestMessage(q));
  if (!q) { results.innerHTML = ''; status.textContent = ''; results.removeAttribute('aria-busy'); return; }
  results.setAttribute('aria-busy', 'true');
  status.textContent = 'Searching…';
  searchTimer = setTimeout(() => runSearch(q, mine), SEARCH_DELAY);
}
async function runSearch(q, mine) {
  const control = searchAbort = new AbortController();
  let api, found;
  try {
    api = exeqra && await exeqra;
    if (!api) throw new Error('EXEQRA is not set up');
    found = await api.queryListing({ q, limit: 20 }, { signal: control.signal });
  } catch {
    if (mine !== searchRun || control.signal.aborted) return;
    results.innerHTML = '';
    results.removeAttribute('aria-busy');
    status.textContent = 'Suggestions couldn’t load. Press Enter to search anyway.';
    return;
  }
  if (mine !== searchRun || input.value.trim() !== q) return;
  const list = found.products, total = Math.max(found.total || 0, list.length);
  results.innerHTML = list.slice(0, SEARCH_SHOW).map(p => '<li><a href="' + root + p.path + '">' + photoHTML(p, '64px') + '<span>' + esc(p.name) + '<small>' + esc(p.category) + '</small></span><strong>' + money(priceOf(p, 'M')) + '</strong></a></li>').join('') +
    (total > SEARCH_SHOW ? '<li><a class="all" href="' + root + 'jerseys/?q=' + encodeURIComponent(q) + '">See all ' + total + ' results</a></li>' : '');
  results.removeAttribute('aria-busy');
  teamChips.hidden = Boolean(total);
  status.textContent = total ? total + (total === 1 ? ' jersey' : ' jerseys') : 'We don’t list a jersey for “' + q + '”.';
}
input.addEventListener('input', renderSearch);
input.form?.addEventListener('submit', () => analytics.search(input.value)); // Enter searches the catalogue at jerseys/?q=
$('#search').addEventListener('keydown', e => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const stops = [input, ...$$('a', results)], i = stops.indexOf(document.activeElement);
  const next = stops[i + (e.key === 'ArrowDown' ? 1 : -1)];
  if (i > -1 && next) { e.preventDefault(); next.focus(); }
});
document.addEventListener('keydown', e => {
  if (e.key === '/' && !e.target.matches('input,textarea,select') && !$('dialog[open]')) { e.preventDefault(); openDialog($('#search')); startSearch(); }
});

const bagQuantity = (id, size) => bag().find(l => l.id === id && l.size === size)?.quantity || 0;

// view_item, once the live EXEQRA price has replaced the placeholder (or straight away when the shop isn't connected to EXEQRA).
function trackView(product) {
  // The price the shopper sees (the default size's live price), falling back to the product price.
  const send = () => {
    if (product.priceUnavailable) return;
    const shown = Number(($('.buy-price .price')?.childNodes[0]?.textContent || '').replace(/[^\d.]/g, ''));
    analytics.viewItem(shown > 0 ? { ...product, price: shown } : product);
  };
  const price = $('.buy-price');
  if (!product.awaitingLive || !price || price.getAttribute('aria-busy') !== 'true') return send();
  const done = () => { mo.disconnect(); clearTimeout(timer); send(); };
  const mo = new MutationObserver(() => { if (!product.awaitingLive) done(); });
  const timer = setTimeout(done, 15000);
  mo.observe(price, { attributes: true, childList: true, subtree: true });
}

/* Order form */
function readOrder(form, product, store) {
  const size = form.elements.size.value || '', raw = form.elements.quantity.value.trim(), quantity = Number(raw), pincode = form.elements.pincode.value.trim();
  const errors = {};
  if (!size) errors.size = 'Select a size to continue.';
  if (!raw || !Number.isInteger(quantity) || quantity < 1 || quantity > store.maxQuantity) errors.quantity = 'Enter a quantity from 1 to ' + store.maxQuantity + '.';
  if (pincode && !/^[1-9]\d{5}$/.test(pincode)) errors.pincode = 'Enter a 6-digit PIN code, or leave it empty.';
  return { errors, order: { product, size, quantity, name: form.elements.name.value.trim(), pincode } };
}
export function bindOrder(form, product, store) {
  const button = $('[data-order-now]', form), sent = $('[data-sent]', form), qty = form.elements.quantity;
  const plainLink = button.href;
  const update = () => {
    const { errors, order } = readOrder(form, product, store);
    order.deal = errors.quantity ? undefined : dealFor([{ id: product.id, category: product.category, price: priceOf(product, order.size), quantity: order.quantity }]);
    button.href = Object.keys(errors).length || product.awaitingLive || product.priceUnavailable ? plainLink : waLink(store.whatsappNumber, orderMessage(order));
    $('[data-total]', form).textContent = errors.quantity ? '' : order.deal.discount ? order.deal.codes.join(', ') + ': ' + money(order.deal.discount) + ' off. Estimated total ' + money(order.deal.total) : order.quantity > 1 ? order.quantity + ' jerseys, ' + money(priceOf(product, order.size) * order.quantity) : '';
    $$('[data-step]', form).forEach(b => { b.disabled = b.dataset.step < 0 ? qty.value <= 1 : qty.value >= store.maxQuantity; });
    form.dispatchEvent(new CustomEvent('orderchange', { detail: order }));
    return { errors, order };
  };
  form.addEventListener('input', e => { const { errors } = update(); if (!errors[e.target.name] || e.target.name === 'quantity') setError(form, e.target.name, errors[e.target.name] || ''); sent.hidden = true; });
  form.addEventListener('change', e => { const { errors } = update(); setError(form, e.target.name, errors[e.target.name] || ''); });
  form.addEventListener('submit', e => { e.preventDefault(); button.click(); });
  form.addEventListener('click', async e => {
    const step = e.target.closest('[data-step]');
    if (step) { qty.value = Math.min(store.maxQuantity, Math.max(1, (parseInt(qty.value, 10) || 0) + Number(step.dataset.step))); qty.dispatchEvent(new Event('input', { bubbles: true })); }
    const copy = e.target.closest('[data-copy]');
    if (copy) {
      try { await navigator.clipboard.writeText(orderMessage(update().order)); copy.textContent = 'copied'; } catch { copy.textContent = 'couldn’t copy'; }
      setTimeout(() => { copy.textContent = 'copy the message'; }, 2500);
    }
  });
  const check = keys => { // shows what's missing and moves to it. True when nothing is.
    if (product.awaitingLive || product.priceUnavailable) { // the live EXEQRA price isn't here yet, or couldn't load: never order at a built-in price
      $('[data-added]', form).innerHTML = '<p>' + (product.awaitingLive ? 'One moment, the current price is still loading.' : 'The current price couldn’t load. Refresh the page to try again.') + '</p>';
      return false;
    }
    const { errors } = update();
    keys.forEach(k => setError(form, k, errors[k] || ''));
    const first = keys.find(k => errors[k]);
    if (first) {
      if (first === 'pincode') $('.extra', form).open = true;
      const target = first === 'size' ? $('input[name=size]:not(:disabled)', form) : form.elements[first];
      target?.focus({ preventScroll: true });
      (first === 'size' ? $('.sizes', form) : target)?.scrollIntoView({ block: 'center' });
    }
    return !first;
  };
  $('[data-add]', form).addEventListener('click', () => {
    if (!check(['size', 'quantity'])) return;
    const { order } = update(), had = bagQuantity(product.id, order.size), problem = addToBag({ id: product.id, size: order.size, quantity: order.quantity }, store.maxQuantity);
    analytics.addToCart(product, order.size, bagQuantity(product.id, order.size) - had, priceOf(product, order.size));
    $('[data-added]', form).innerHTML = '<p>' + esc(problem || 'Added to your bag: size ' + order.size + (order.quantity > 1 ? ', ' + order.quantity + ' jerseys' : '') + '.') + '</p><button type="button" class="link" data-open="cart">View bag</button>';
  });
  button.addEventListener('click', e => {
    if (!check(['size', 'quantity', 'pincode'])) return e.preventDefault();
    const { order } = update();
    noteEnquiry([{ id: product.id, size: order.size, quantity: order.quantity }], order.deal.total);
    analytics.checkoutEnquiry({ lines: [{ product, size: order.size, quantity: order.quantity, price: priceOf(product, order.size) }], deal: order.deal, source: 'product' });
    recordWhatsAppEnquiry({ items: [enquiryItem(product, order.size, order.quantity)], deal: order.deal, customer_name: order.name, pincode: order.pincode, whatsapp_message: decodeURIComponent(new URL(button.href).searchParams.get('text') || '') });
    $('[data-sent-link]', form).href = button.href;
    sent.hidden = false;
  });
  document.addEventListener('saved', () => { if (form.isConnected) update(); }); // a code added or removed elsewhere
  if (codes().length) loadCoupons().then(update, () => {});
  update();
}

/* Back in stock: a WhatsApp request with the size filled in */
function bindNotify(form, product, store) {
  if (!form) return;
  const send = $('[data-notify-send]', form), size = () => $('input[name=size]:checked', form)?.value || '';
  const update = () => { send.href = waLink(store.whatsappNumber, restockMessage(product, size(), form.elements.contact.value.trim())); };
  form.addEventListener('input', e => { setError(form, e.target.name, ''); update(); });
  form.addEventListener('submit', e => { e.preventDefault(); send.click(); });
  send.addEventListener('click', e => {
    const noSize = size() ? '' : 'Select a size to continue.', bad = contactError(form.elements.contact.value.trim());
    setError(form, 'size', noSize);
    setError(form, 'contact', bad);
    if (noSize || bad) { e.preventDefault(); (noSize ? $('input[name=size]', form) : form.elements.contact).focus(); }
  });
  update();
}

/* Product page */
const pageForm = $('.buy [data-order]'), page = $('#product') && JSON.parse($('#product').textContent);
if (page) {
  bindNotify($('.buy [data-notify]'), page.product, page.store);
  const others = viewed().filter(id => id !== page.product.id);
  noteViewed(page.product.id);
  trackView(page.product);
  if (others.length) catalog().then(({ products }) => {
    const items = others.map(id => products.find(p => p.id === id)).filter(Boolean).slice(0, 4), box = $('[data-recent]');
    if (!items.length) return;
    $('.grid', box).innerHTML = items.map(p => cardHTML(p, '(min-width:900px) 25vw, 44vw')).join('');
    box.hidden = false;
    syncSaved();
  }).catch(() => {});
}
function bindPageOrder(form, product, store) {
  bindOrder(form, product, store);
  const bar = $('[data-sticky]'), order = $('[data-order-now]', form);
  form.addEventListener('orderchange', e => { if (product.sizePrices) $('.buy-price').innerHTML = priceHTML({ ...product, price: priceOf(product, e.detail.size), compareAtPrice: product.sizePrices[e.detail.size] ? undefined : product.compareAtPrice }); });
  if (!bar) return () => {};
  const watch = new IntersectionObserver(([e]) => { const show = !e.isIntersecting; bar.classList.toggle('on', show); bar.inert = !show; }), press = () => order.click();
  watch.observe(order);
  form.addEventListener('orderchange', e => { $('strong', bar).textContent = money(priceOf(product, e.detail.size)); $('[data-sticky-size]').textContent = e.detail.size ? 'Size ' + e.detail.size + (e.detail.quantity > 1 ? ', ' + e.detail.quantity + ' jerseys' : '') : 'Select a size'; });
  $('[data-sticky-order]').addEventListener('click', press);
  return () => { watch.disconnect(); $('[data-sticky-order]').removeEventListener('click', press); }; // when live stock replaces the form
}
const unbindPageOrder = pageForm && bindPageOrder(pageForm, page.product, page.store);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-zoom]'), box = $('#zoom');
  if (!b || b.hasAttribute('disabled')) return;
  const img = $('img', box);
  box.dataset.alt ??= img.alt;
  img.alt = b.dataset.zoomAlt || box.dataset.alt;
  img.src = b.dataset.zoom;
  $('.zoom-scroll', box).classList.remove('in');
  openDialog(box);
});
$('#zoom .zoom-scroll')?.addEventListener('click', e => {
  const box = e.currentTarget, r = box.firstElementChild.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  if (box.classList.toggle('in')) { box.scrollLeft = x * box.scrollWidth - box.clientWidth / 2; box.scrollTop = y * box.scrollHeight - box.clientHeight / 2; }
});

/* Several photos: the thumbnails and the swipe strip follow each other */
function bindGallery() {
  const gallery = $('[data-gallery]');
  if (!gallery) return;
  const thumbs = $$('[data-thumb]');
  thumbs.forEach(t => t.addEventListener('click', () => gallery.scrollTo({ left: t.dataset.thumb * gallery.clientWidth, behavior: calm.matches ? 'auto' : 'smooth' })));
  gallery.addEventListener('scroll', () => { const at = Math.round(gallery.scrollLeft / gallery.clientWidth); thumbs.forEach((t, i) => i === at ? t.setAttribute('aria-current', 'true') : t.removeAttribute('aria-current')); }, { passive: true });
}
bindGallery();

/* Back to results keeps the filters, search and scroll position of the list you came from */
const back = $('[data-back]');
if (back && document.referrer) {
  const last = sessionStorage.getItem('last-list');
  if (last && last.split('#')[0] === document.referrer.split('#')[0]) {
    back.href = last;
    back.hidden = false;
    back.addEventListener('click', e => { if (history.length > 1 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); history.back(); } });
  }
}

/* Quick order */
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-quick]');
  if (!b) return;
  b.setAttribute('aria-busy', 'true');
  try {
    const { products, store } = await catalog();
    const p = products.find(x => x.id === Number(b.dataset.quick));
    if (!p || p.soldOut) throw new Error('open the page instead');
    $('[data-quick-body]').innerHTML = '<div class="quick-photo">' + photoHTML(p, '(min-width:700px) 40vw, 90vw', p.name + ' jersey') + '</div><div class="quick-text"><h2 id="quick-title">' + esc(p.name) + '</h2><p class="buy-price">' + (p.live ? priceHTML(p) : money(p.price) + (p.compareAtPrice ? ' <s>' + money(p.compareAtPrice) + '</s>' : '')) + '</p>' + (p.version ? '<p class="card-version">' + esc(p.version) + '</p>' : '') + orderForm(p, store, 'k') + '<a class="question" href="' + root + p.path + '">See full details</a></div>';
    b.closest('dialog')?.close();
    bindOrder($('#quick [data-order]'), p, store);
    if (p.sizePrices) { const show = e => { $('#quick .buy-price').innerHTML = priceHTML({ ...p, price: priceOf(p, e.detail.size), compareAtPrice: p.sizePrices[e.detail.size] ? undefined : p.compareAtPrice }); }; $('#quick [data-order]').addEventListener('orderchange', show); }
    bindNotify($('#quick [data-notify]'), p, store);
    syncSaved();
    openDialog($('#quick'));
  } catch { location.href = b.dataset.href; }
  b.removeAttribute('aria-busy');
});

/* Size guide: sends real measurements to the store */
$('[data-fit]').addEventListener('submit', e => {
  e.preventDefault();
  const form = e.target, get = k => ({ v: form.elements[k].value, ok: form.elements[k].value !== '' && form.elements[k].checkValidity() });
  const chest = get('chest'), length = get('hem');
  setError(form, 'chest', chest.ok ? '' : 'Enter the chest width in cm, from 30 to 90.');
  setError(form, 'hem', length.ok ? '' : 'Enter the length in cm, from 40 to 110.');
  if (!chest.ok || !length.ok) return form.elements[chest.ok ? 'hem' : 'chest'].focus();
  const name = $('.buy h1')?.textContent || ($('#quick').open && $('#quick-title')?.textContent);
  const number = new URL($('.top-actions a[target]').href).pathname.slice(1);
  window.open(waLink(number, 'Hi! Which size should I order?\n' + (name ? '\nProduct: ' + name : '') + '\nA shirt that fits me measures:\nChest, armpit to armpit: ' + chest.v + ' cm\nLength, collar to hem: ' + length.v + ' cm'), '_blank', 'noopener');
});

/* Home: hovering a team shows its jersey */
// The team list is drawn from EXEQRA after load, so listen on the document rather than on each link.
for (const type of ['pointerover', 'focusin']) document.addEventListener(type, e => { const a = e.target.closest?.('[data-team-photo]'); if (a) $$('[data-photo]').forEach(d => d.classList.toggle('on', d.dataset.photo === a.dataset.teamPhoto)); });

/* Live prices, stock, photos and reviews, when the shop is connected to EXEQRA */
if (exeqra) import('./live.js').then(m => m.start({ page, bindPageOrder, unbindPageOrder, bindNotify, bindGallery, bindRail })).catch(() => {});

/* Write a review, when sign-in is set up */
if (page && $('#auth') && $('[data-review-write]')) import('./review.js').then(m => m.start(page)).catch(() => {});

/* Header account link: a small gold dot when this browser is signed in to Firebase (read from its own saved sign-in, without loading Firebase) */
{
  const link = $('.top-account');
  const signedIn = () => new Promise(done => {
    if (!link || !('indexedDB' in window)) return done(false);
    let open;
    try { open = indexedDB.open('firebaseLocalStorageDb'); } catch { return done(false); }
    open.onupgradeneeded = () => { open.transaction.abort(); done(false); }; // no saved sign-in yet: don't create the database
    open.onerror = () => done(false);
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains('firebaseLocalStorage')) { db.close(); return done(false); }
      const keys = db.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAllKeys();
      keys.onsuccess = () => { db.close(); done(keys.result.some(k => String(k).startsWith('firebase:authUser:'))); };
      keys.onerror = () => { db.close(); done(false); };
    };
  });
  const mark = async () => { if (link) link.classList.toggle('is-signed-in', await signedIn()); };
  mark();
  addEventListener('pageshow', mark);
}
