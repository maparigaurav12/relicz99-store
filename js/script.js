import { esc, money, waLink, orderMessage, orderForm, searchItems, initials } from './shared.js';

const root = document.documentElement.dataset.root;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const calm = matchMedia('(prefers-reduced-motion:reduce)');

/* Catalogue: loaded the first time search or quick order needs it */
let catalogPromise;
export function catalog() {
  catalogPromise ||= fetch(root + 'assets/catalog.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { catalogPromise = undefined; throw e; });
  return catalogPromise;
}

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
const openDialog = d => { if (d && !d.open) d.showModal(); };
document.addEventListener('click', e => {
  const opener = e.target.closest('[data-open]');
  if (opener) {
    e.preventDefault();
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
$$('.rail').forEach(rail => {
  const buttons = $$('[data-rail]', rail.closest('section'));
  const sync = () => buttons.forEach(b => { b.disabled = b.dataset.rail < 0 ? rail.scrollLeft < 8 : rail.scrollLeft > rail.scrollWidth - rail.clientWidth - 8; });
  buttons.forEach(b => b.addEventListener('click', () => rail.scrollBy({ left: b.dataset.rail * rail.clientWidth * .75, behavior: calm.matches ? 'auto' : 'smooth' })));
  rail.addEventListener('scroll', sync, { passive: true });
  sync();
});

/* Search */
const input = $('#q'), results = $('[data-search-results]'), status = $('[data-search-status]'), teamChips = $('[data-search-teams]');
function startSearch() { input.focus(); catalog().catch(() => {}); renderSearch(); }
async function renderSearch() {
  const q = input.value.trim();
  teamChips.hidden = Boolean(q);
  if (!q) { results.innerHTML = ''; status.textContent = ''; return; }
  let data;
  try { data = await catalog(); } catch {
    results.innerHTML = '';
    status.textContent = 'Suggestions couldn’t load. Press Enter to search anyway.';
    return;
  }
  if (input.value.trim() !== q) return;
  const found = searchItems(data.products, q);
  results.innerHTML = found.slice(0, 6).map(p => '<li><a href="' + root + p.path + '">' + (p.photo ? '<img src="' + root + p.photo.base + '-400.webp" alt="" width="64" height="80"' + (p.photo.bleed ? ' class="bleed"' : '') + ' data-initials="' + esc(initials(p.name)) + '">' : '<div class="no-photo"><span>' + esc(initials(p.name)) + '</span></div>') + '<span>' + esc(p.name) + '<small>' + esc(p.category) + '</small></span><strong>' + money(p.price) + '</strong></a></li>').join('') +
    (found.length > 6 ? '<li><a class="all" href="' + root + 'jerseys/?q=' + encodeURIComponent(q) + '">See all ' + found.length + ' results</a></li>' : '') +
    (found.length ? '' : '<li><a class="all" target="_blank" rel="noopener" href="' + esc(waLink(data.store.whatsappNumber, "Hi! I'm looking for a jersey I can't find on your website:\n\nTeam or player: " + q)) + '">Ask us to find it on WhatsApp</a></li>');
  teamChips.hidden = Boolean(found.length);
  status.textContent = found.length ? found.length + (found.length === 1 ? ' jersey' : ' jerseys') : 'We don’t list a jersey for “' + q + '”.';
}
input.addEventListener('input', renderSearch);
$('#search').addEventListener('keydown', e => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const stops = [input, ...$$('a', results)], i = stops.indexOf(document.activeElement);
  const next = stops[i + (e.key === 'ArrowDown' ? 1 : -1)];
  if (i > -1 && next) { e.preventDefault(); next.focus(); }
});
document.addEventListener('keydown', e => {
  if (e.key === '/' && !e.target.matches('input,textarea,select') && !$('dialog[open]')) { e.preventDefault(); openDialog($('#search')); startSearch(); }
});

/* Order form */
const setError = (form, key, text) => {
  const el = $('[data-error="' + key + '"]', form);
  if (el) el.textContent = text;
  const field = form.elements[key];
  if (field instanceof Element) text ? field.setAttribute('aria-invalid', 'true') : field.removeAttribute('aria-invalid');
  if (key === 'size') $('.sizes', form)?.classList.toggle('bad', Boolean(text));
};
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
    button.href = Object.keys(errors).length ? plainLink : waLink(store.whatsappNumber, orderMessage(order));
    $('[data-total]', form).textContent = !errors.quantity && order.quantity > 1 ? order.quantity + ' jerseys, ' + money(product.price * order.quantity) : '';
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
      try { await navigator.clipboard.writeText(orderMessage(readOrder(form, product, store).order)); copy.textContent = 'copied'; } catch { copy.textContent = 'couldn’t copy'; }
      setTimeout(() => { copy.textContent = 'copy the message'; }, 2500);
    }
  });
  button.addEventListener('click', e => {
    const { errors } = update();
    ['size', 'quantity', 'pincode'].forEach(k => setError(form, k, errors[k] || ''));
    const first = Object.keys(errors)[0];
    if (first) {
      e.preventDefault();
      if (first === 'pincode') $('.extra', form).open = true;
      const target = first === 'size' ? $('input[name=size]:not(:disabled)', form) : form.elements[first];
      target?.focus({ preventScroll: true });
      (first === 'size' ? $('.sizes', form) : target)?.scrollIntoView({ block: 'center' });
      return;
    }
    $('[data-sent-link]', form).href = button.href;
    sent.hidden = false;
  });
  update();
}

/* Product page */
const pageForm = $('.buy [data-order]');
if (pageForm) {
  const { product, store } = JSON.parse($('#product').textContent);
  bindOrder(pageForm, product, store);

  const bar = $('[data-sticky]'), order = $('[data-order-now]', pageForm);
  new IntersectionObserver(([e]) => { const show = !e.isIntersecting; bar.classList.toggle('on', show); bar.inert = !show; }).observe(order);
  pageForm.addEventListener('orderchange', e => { $('[data-sticky-size]').textContent = e.detail.size ? 'Size ' + e.detail.size + (e.detail.quantity > 1 ? ', ' + e.detail.quantity + ' jerseys' : '') : 'Select a size'; });
  $('[data-sticky-order]').addEventListener('click', () => order.click());
}
$$('[data-zoom]').forEach(b => b.addEventListener('click', () => {
  const box = $('#zoom');
  $('img', box).src = b.dataset.zoom;
  openDialog(box);
}));
$('#zoom .zoom-scroll')?.addEventListener('click', e => {
  const box = e.currentTarget, r = box.firstElementChild.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  if (box.classList.toggle('in')) { box.scrollLeft = x * box.scrollWidth - box.clientWidth / 2; box.scrollTop = y * box.scrollHeight - box.clientHeight / 2; }
});

/* Several photos: the thumbnails and the swipe strip follow each other */
const gallery = $('[data-gallery]');
if (gallery) {
  const thumbs = $$('[data-thumb]');
  thumbs.forEach(t => t.addEventListener('click', () => gallery.scrollTo({ left: t.dataset.thumb * gallery.clientWidth, behavior: calm.matches ? 'auto' : 'smooth' })));
  gallery.addEventListener('scroll', () => { const at = Math.round(gallery.scrollLeft / gallery.clientWidth); thumbs.forEach((t, i) => i === at ? t.setAttribute('aria-current', 'true') : t.removeAttribute('aria-current')); }, { passive: true });
}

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
    const w = p.photo && (p.photo.widths.find(x => x >= 800) || p.photo.widths.at(-1));
    $('[data-quick-body]').innerHTML = '<div class="quick-photo">' + (p.photo ? '<img src="' + root + p.photo.base + '-' + w + '.webp" alt="' + esc(p.name) + ' jersey" data-initials="' + esc(initials(p.name)) + '"' + (p.photo.bleed ? ' class="bleed"' : '') + '>' : '<div class="no-photo"><span>' + esc(initials(p.name)) + '</span></div>') + '</div><div class="quick-text"><h2 id="quick-title">' + esc(p.name) + '</h2><p class="buy-price">' + money(p.price) + (p.compareAtPrice ? ' <s>' + money(p.compareAtPrice) + '</s>' : '') + '</p>' + (p.version ? '<p class="card-version">' + esc(p.version) + '</p>' : '') + orderForm(p, store, 'k') + '<a class="question" href="' + root + p.path + '">See full details</a></div>';
    bindOrder($('#quick form'), p, store);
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
$$('[data-team-photo]').forEach(a => ['pointerenter', 'focus'].forEach(type => a.addEventListener(type, () => $$('[data-photo]').forEach(d => d.classList.toggle('on', d.dataset.photo === a.dataset.teamPhoto)))));
