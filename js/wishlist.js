// Saved jerseys: the heart on every jersey, the count in the header and the saved panel.
import { esc, money } from './shared.js';
import { $, $$, root, catalog, load, loadList, save, photoHTML } from './ui.js';

export const saved = () => loadList('wishlist').filter(Number.isInteger);
export const toggleSaved = id => { const ids = saved(); save('wishlist', ids.includes(id) ? ids.filter(x => x !== id) : [id, ...ids]); };
export const noteViewed = id => save('viewed', [id, ...viewed().filter(x => x !== id)].slice(0, 9));
export const viewed = () => loadList('viewed').filter(Number.isInteger);

export function setBadge(name, n, label) {
  $$('[data-badge=' + name + ']').forEach(b => { b.textContent = n > 99 ? '99+' : n || ''; });
  $$('.top [data-open=' + name + ']').forEach(b => b.setAttribute('aria-label', label + (n ? ', ' + n : '')));
}
export function syncSaved() {
  const ids = saved();
  $$('[data-save]').forEach(b => b.setAttribute('aria-pressed', ids.includes(Number(b.dataset.save))));
  setBadge('wishlist', ids.length, 'Saved jerseys');
}

export async function renderSaved() {
  const list = $('[data-saved-lines]'), empty = $('[data-saved-empty]'), status = $('[data-saved-status]'), ids = saved();
  empty.hidden = ids.length > 0;
  status.textContent = '';
  if (!ids.length) { list.innerHTML = ''; return; }
  let data;
  try { data = await catalog(); } catch { status.textContent = 'Your saved jerseys couldn’t load. Check your connection and open this again.'; return; }
  list.innerHTML = saved().map(id => data.products.find(p => p.id === id)).filter(Boolean).map(p => '<li class="line"><a class="line-photo" href="' + root + p.path + '" tabindex="-1" aria-hidden="true">' + photoHTML(p, '96px') + '</a><div class="line-text"><h3><a href="' + root + p.path + '">' + esc(p.name) + '</a></h3>' + (p.version ? '<p class="card-version">' + esc(p.version) + '</p>' : '') + '<p class="line-price">' + money(p.price) + '</p>' +
    '<div class="line-row">' + (p.soldOut ? '<a class="link" href="' + root + p.path + '">Sold out. Get notified</a>' : '<button type="button" class="link" data-quick="' + p.id + '" data-href="' + root + p.path + '">Choose a size<span class="sr"> for ' + esc(p.name) + '</span></button>') + '<button type="button" class="link quiet" data-unsave="' + p.id + '">Remove<span class="sr"> ' + esc(p.name) + '</span></button></div></div></li>').join('');
  if (!list.children.length) empty.hidden = false;
}

document.addEventListener('click', e => {
  const heart = e.target.closest('[data-save]'), remove = e.target.closest('[data-unsave]');
  if (heart) toggleSaved(Number(heart.dataset.save));
  if (remove) {
    const i = $$('[data-unsave]').indexOf(remove);
    toggleSaved(Number(remove.dataset.unsave));
    renderSaved().then(() => { const left = $$('[data-unsave]'); (left[i] || left.at(-1) || $('#wishlist [data-close]')).focus(); });
  }
});
document.addEventListener('saved', () => { syncSaved(); });
