// Small helpers every page script shares: finding elements, dialogs, the jersey catalogue and what this browser remembers.
import { esc, money, waLink, initials, priceHTML, flagHTML, saveButton } from './shared.js';

export const root = document.documentElement.dataset.root;
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const openDialog = d => { if (d && !d.open) d.showModal(); };

/* Live catalogue: only there when the build was given an EXEQRA address. Otherwise this is null and nothing extra is loaded. */
export const exeqra = document.getElementById('exeqra') ? import('./exeqra.js').catch(() => null) : null;

/* Catalogue: loaded from EXEQRA the first time something needs it. Rejects when EXEQRA can't be read; there is no local copy. */
let catalogPromise;
export function catalog() {
  catalogPromise ||= (async () => {
    const api = exeqra && await exeqra;
    if (!api) throw new Error('EXEQRA is not set up');
    return api.loadCatalog();
  })().catch(e => { catalogPromise = undefined; throw e; });
  return catalogPromise;
}
export async function retryCatalog() { catalogPromise = undefined; const api = exeqra && await exeqra; api?.forgetCatalog(); return catalog(); }

/* Browser storage. Nothing here leaves the device. Falls back to memory when storage is blocked or full. */
const PREFIX = 'relicz99:', memory = {};
export function load(key, fallback) {
  if (key in memory) return memory[key];
  try { return JSON.parse(localStorage.getItem(PREFIX + key)) ?? fallback; } catch { return fallback; }
}
export function save(key, value) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); delete memory[key]; } catch { memory[key] = value; }
  document.dispatchEvent(new CustomEvent('saved', { detail: key }));
}
export function forgetAll() {
  for (const k of ['bag', 'codes', 'wishlist', 'viewed', 'enquiries', 'referral', 'creator', 'signInEmail', 'coupon-owner']) { delete memory[k]; try { localStorage.removeItem(PREFIX + k); } catch {} }
  document.dispatchEvent(new CustomEvent('saved'));
}
export const loadList = key => { const v = load(key, []); return Array.isArray(v) ? v : []; };
addEventListener('storage', e => { if (e.key === null || e.key.startsWith(PREFIX)) document.dispatchEvent(new CustomEvent('saved')); }); // another tab changed something
addEventListener('pageshow', e => { if (e.persisted) document.dispatchEvent(new CustomEvent('saved')); });

/* Pieces drawn in the browser */
export const photoHTML = (p, sizes, alt = '') => p.image
  ? '<img src="' + esc(p.image) + '" sizes="' + sizes + '" alt="' + esc(alt) + '" loading="lazy" decoding="async" data-initials="' + esc(initials(p.name)) + '">'
  : p.photo
  ? '<img src="' + root + p.photo.base + '-400.webp" srcset="' + p.photo.widths.map(w => root + p.photo.base + '-' + w + '.webp ' + w + 'w').join(', ') + '" sizes="' + sizes + '" alt="' + esc(alt) + '" loading="lazy" decoding="async"' + (p.photo.bleed ? ' class="bleed"' : '') + ' data-initials="' + esc(initials(p.name)) + '">'
  : '<div class="no-photo"><span>' + esc(initials(p.name)) + '</span></div>';
const arrow = '<svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6"/></svg>';
export const cardHTML = (p, sizes, order = false) => {
  const linked = p.hasPage !== false, name = linked ? '<a href="' + root + p.path + '">' + esc(p.name) + '</a>' : esc(p.name);
  const open = p.soldOut ? '' : (p.sizes || ['S', 'M', 'L', 'XL', 'XXL']).filter(x => !(p.soldOutSizes || []).includes(x)).join('|');
  return '<article class="card' + (p.soldOut ? ' is-out' : '') + '" data-id="' + p.id + '" data-team="' + esc(p.team || '') + '" data-kit="' + esc(p.kit || '') + '" data-season="' + esc(p.season || '') + '" data-colour="' + esc(p.colour || '') + '" data-price="' + p.price +
  '" data-size="' + esc(open) + '" data-name="' + esc(p.name) + '" data-terms="' + esc(p.terms || p.name) + '"><div class="card-photo">' + (linked ? '' : '') + photoHTML(p, sizes, p.name + ' jersey') + flagHTML(p) + (linked ? saveButton(p) : '') + '</div>' +
  '<div class="card-text">' + (p.version ? '<p class="card-version">' + esc(p.version) + '</p>' : '') + '<h3>' + name + '</h3>' + (p.colour ? '<p class="card-meta">' + esc(p.colour) + '</p>' : '') + '</div>' +
  '<div class="card-buy"><p class="card-price">' + priceHTML(p) + '</p>' + (linked ? '<button type="button" class="card-order" data-quick="' + p.id + '" data-href="' + root + p.path + '"><span>' + (p.soldOut ? 'View jersey' : 'Order now') + '<span class="sr">, ' + esc(p.name) + '</span></span>' + arrow + '</button>' : '<a class="card-order" target="_blank" rel="noopener" href="' + esc(waLink(storeNumber(), p.soldOut ? 'Hi! Please tell me when this jersey is back in stock:\n\nProduct: ' + p.name + '\nSize: ' : "Hi! I'm interested in ordering:\n\nProduct: " + p.name + '\nPrice: ' + money(p.price) + '\nSize: ')) + '">' + (p.soldOut ? 'Ask us' : 'Order now') + '<span class="sr">, ' + esc(p.name) + '</span></a>') + '</div></article>';
};
const storeNumber = () => { try { return JSON.parse(document.getElementById('store').textContent).whatsappNumber || ''; } catch { return ''; } };
// A jersey that is in EXEQRA but has no page here yet. It can be asked for on WhatsApp, not opened, saved or put in the bag.
export const extraCardHTML = (p, store) => '<article class="card is-extra' + (p.soldOut ? ' is-out' : '') + '"><div class="card-photo">' + (p.image ? '<img src="' + esc(p.image) + '" alt="' + esc(p.name) + ' jersey" loading="lazy" decoding="async" data-initials="' + esc(initials(p.name)) + '">' : '<div class="no-photo"><span>' + esc(initials(p.name)) + '</span></div>') + flagHTML(p) + '</div><div class="card-text"><h3>' + esc(p.name) + '</h3></div>' +
  '<div class="card-buy"><p class="card-price">' + priceHTML(p) + '</p><a class="card-order" target="_blank" rel="noopener" href="' + esc(waLink(store.whatsappNumber, p.soldOut ? 'Hi! Please tell me when this jersey is back in stock:\n\nProduct: ' + p.name + '\nSize: ' : "Hi! I'm interested in ordering:\n\nProduct: " + p.name + '\nPrice: ' + money(p.price) + '\nSize: ')) + '">' + (p.soldOut ? 'Ask us' : 'Order now') + '<span class="sr">, ' + esc(p.name) + '</span></a></div></article>';

/* Form errors */
export function setError(form, key, text) {
  const el = $('[data-error="' + key + '"]', form);
  if (el) el.textContent = text;
  const field = form.elements[key];
  if (field instanceof Element) text ? field.setAttribute('aria-invalid', 'true') : field.removeAttribute('aria-invalid');
  if (key === 'size') $('.sizes', form)?.classList.toggle('bad', Boolean(text));
}
// Optional phone number or email. Returns an error message, or ''.
export const contactError = v => !v || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) || (/^\+?[\d\s()-]+$/.test(v) && /^\d{10,13}$/.test(v.replace(/\D/g, ''))) ? '' : 'Enter a 10-digit number or an email address, or leave it empty.';
