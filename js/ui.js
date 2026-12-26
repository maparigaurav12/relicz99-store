// Small helpers every page script shares: finding elements, dialogs, the jersey catalogue and what this browser remembers.
import { esc, money, initials, saveButton } from './shared.js';

export const root = document.documentElement.dataset.root;
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const openDialog = d => { if (d && !d.open) d.showModal(); };

/* Catalogue: loaded the first time something needs it */
let catalogPromise;
export function catalog() {
  catalogPromise ||= fetch(root + 'assets/catalog.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { catalogPromise = undefined; throw e; });
  return catalogPromise;
}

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
  for (const k of ['bag', 'codes', 'wishlist', 'viewed', 'enquiries', 'referral', 'creator']) { delete memory[k]; try { localStorage.removeItem(PREFIX + k); } catch {} }
  document.dispatchEvent(new CustomEvent('saved'));
}
export const loadList = key => { const v = load(key, []); return Array.isArray(v) ? v : []; };
addEventListener('storage', e => { if (e.key === null || e.key.startsWith(PREFIX)) document.dispatchEvent(new CustomEvent('saved')); }); // another tab changed something
addEventListener('pageshow', e => { if (e.persisted) document.dispatchEvent(new CustomEvent('saved')); });

/* Pieces drawn in the browser */
export const photoHTML = (p, sizes, alt = '') => p.photo
  ? '<img src="' + root + p.photo.base + '-400.webp" srcset="' + p.photo.widths.map(w => root + p.photo.base + '-' + w + '.webp ' + w + 'w').join(', ') + '" sizes="' + sizes + '" alt="' + esc(alt) + '" loading="lazy" decoding="async"' + (p.photo.bleed ? ' class="bleed"' : '') + ' data-initials="' + esc(initials(p.name)) + '">'
  : '<div class="no-photo"><span>' + esc(initials(p.name)) + '</span></div>';
export const cardHTML = (p, sizes) => '<article class="card' + (p.soldOut ? ' is-out' : '') + '"><div class="card-photo">' + photoHTML(p, sizes, p.name + ' jersey') + (p.soldOut ? '<span class="flag">Sold out</span>' : '') + saveButton(p) + '</div>' +
  '<div class="card-text">' + (p.version ? '<p class="card-version">' + esc(p.version) + '</p>' : '') + '<h3><a href="' + root + p.path + '">' + esc(p.name) + '</a></h3><p class="card-price"><span class="price">' + money(p.price) + '</span></p></div></article>';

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
