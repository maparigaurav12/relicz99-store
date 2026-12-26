// Account page: shows what this browser has saved. Signing in, the profile and orders are in member.js, loaded only when sign-in is set up.
import { esc, money, priceOf } from './shared.js';
import { $, root, catalog, cardHTML, forgetAll } from './ui.js';
import { attribution } from './attribution.js';
import { addToBag, bagLines, enquiries, renderBag } from './cart.js';
import { saved, syncSaved } from './wishlist.js';

const jerseys = n => n + (n === 1 ? ' jersey' : ' jerseys');
const day = at => new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
let drawing = 0;

async function draw() {
  const turn = ++drawing, from = attribution().referral;
  $('[data-came-from]').hidden = !from;
  if (from) $('[data-came-from] strong').textContent = from;
  let data, bag;
  try { [data, bag] = await Promise.all([catalog(), bagLines()]); } catch { $('[data-local-error]').textContent = 'Your saved jerseys couldn’t load. Check your connection and refresh the page.'; return; }
  if (turn !== drawing) return;
  $('[data-local-error]').textContent = '';
  const find = id => data.products.find(p => p.id === id);

  const live = bag.lines.filter(l => !l.gone), n = live.reduce((sum, l) => sum + l.quantity, 0);
  $('[data-my-bag]').innerHTML = live.length
    ? '<p class="mine-big">' + jerseys(n) + '</p><p>' + money(live.reduce((sum, l) => sum + priceOf(l.product, l.size) * l.quantity, 0)) + ' before any codes.</p><button type="button" class="btn btn-gold" data-open="cart">View bag</button>'
    : '<p>Your bag is empty.</p><a class="link" href="' + root + 'jerseys/">Shop jerseys</a>';

  const past = enquiries().map(e => ({ ...e, items: e.items.map(i => ({ ...i, product: find(i.id) })).filter(i => i.product) })).filter(e => e.items.length);
  $('[data-my-enquiries]').innerHTML = past.length
    ? '<ul class="past">' + past.map((e, i) => '<li><div><h4>' + esc(day(e.at)) + '</h4><p>' + e.items.map(x => esc(x.product.name) + ', size ' + esc(x.size) + (x.quantity > 1 ? ' × ' + x.quantity : '')).join('<br>') + '</p></div><button type="button" class="link" data-again="' + i + '">Add to bag again<span class="sr">, ' + esc(day(e.at)) + '</span></button></li>').join('') + '</ul><p class="fine">These are orders you opened in WhatsApp from this browser. Check your WhatsApp chat for replies and status.</p>'
    : '<p>No orders opened yet. When you press Order now, a copy appears here.</p>';
  $('[data-my-enquiries]').onclick = e => {
    const b = e.target.closest('[data-again]');
    if (!b) return;
    past[b.dataset.again].items.forEach(({ id, size, quantity }) => addToBag({ id, size, quantity }));
    renderBag().then(() => $('#cart').showModal());
  };

  const wish = saved().map(find).filter(Boolean);
  $('[data-my-saved]').innerHTML = wish.length ? '<div class="grid four">' + wish.map(p => cardHTML(p, '(min-width:900px) 25vw, 50vw')).join('') + '</div>' : '<div class="hub-empty"><p class="hub-empty-title">Nothing saved yet</p><p>Press the heart on a jersey to keep it here.</p><a class="btn" href="' + root + 'jerseys/">Browse jerseys</a></div>';
  $('[data-forget-all]').hidden = !(wish.length || bag.lines.length || past.length || from);
  syncSaved();
}
$('[data-forget-all]').addEventListener('click', () => { forgetAll(); $('#mine-title').focus(); });
document.addEventListener('saved', draw);
draw();
// Sign-in: shown when the settings are built in, or when /api/auth-config says the deployment has them. Otherwise the "aren't open yet" notice stays.
const member = $('[data-member]');
if (member) import('./auth.js').then(async ({ authEnabled }) => {
  const on = await authEnabled();
  document.querySelectorAll('[data-auth-intro]').forEach(el => { el.hidden = el.dataset.authIntro === 'on' ? !on : on; }); // the "aren’t open yet" line only if sign-in turns out to be off
  document.querySelectorAll('[data-auth-word]').forEach(el => { el.hidden = (el.dataset.authWord === 'on') !== on; });
  if (!on) { member.hidden = true; document.documentElement.dataset.account = 'off'; return; } // sign-in isn't set up here: keep what this browser saved
  member.hidden = false;
  await import('./member.js');
}).catch(() => {
  if (member.hidden) return;
  const say = $('[data-say=load]');
  if (say) say.textContent = 'Sign-in couldn’t load. Refresh the page to try again.';
  const words = $('[data-load-words]');
  if (words) words.hidden = true;
});
