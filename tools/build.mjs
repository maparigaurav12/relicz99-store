// Turns data/products.json and data/store.json into the static pages GitHub Pages serves.
// Run "npm run build" after editing either file. Output pages are committed; don't edit them by hand.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { esc, money, initials, waLink, orderForm, questionMessage, requestMessage, requestLabel, normalise, heart, saveButton, onSale, priceHTML, flagHTML } from '../js/shared.js';
import { moment } from '../js/coupons.js';

const DATA = process.env.DATA_DIR || 'data', OUT = process.env.OUT_DIR || '.';
const readJSON = (f, dir = DATA) => JSON.parse(fs.readFileSync(path.join(dir, f)));
const store = readJSON('store.json');
const manifest = readJSON('images.json', 'data');
const site = store.siteUrl.replace(/\/?$/, '/');
const version = f => f + '?v=' + crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex').slice(0, 8);

// The browser caches scripts by address, so each one carries its content hash. The import map does the same for scripts that load each other.
const SCRIPTS = ['shared', 'ui', 'coupons', 'attribution', 'wishlist', 'cart'], LIVE_SCRIPTS = ['exeqra', 'live'], AUTH_SCRIPTS = ['auth', 'member', 'review'];

/* EXEQRA live catalogue: off while baseUrl is empty. Pages then carry no setting, and the browser never loads the scripts or calls the server. */
const exeqra = store.exeqra?.baseUrl ? { ...store.exeqra, baseUrl: store.exeqra.baseUrl.replace(/\/+$/, '') } : null;
if (exeqra && !/^https:\/\/[^/\s]|^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(exeqra.baseUrl)) throw new Error('store.json: exeqra.baseUrl must start with https://');
if (exeqra && !['products', 'categories', 'collections', 'collectionItems'].every(k => exeqra.views?.[k])) throw new Error('store.json: exeqra.views is missing a view name'); // reviews and reviewMedia may be left empty until those views are published

/* Sign-in: off until the server address and the Firebase settings are filled in. Until then no page mentions it and nothing extra is loaded. */
const firebase = store.auth?.firebase || {};
const auth = store.auth?.apiBaseUrl && firebase.apiKey ? { apiBaseUrl: store.auth.apiBaseUrl.replace(/\/+$/, ''), firebase: { apiKey: firebase.apiKey, authDomain: firebase.authDomain, projectId: firebase.projectId, appId: firebase.appId } } : null;
if (auth && store.auth.provider !== 'firebase') throw new Error('store.json: auth.provider must be "firebase"');
if (auth && !/^https:\/\/[^/\s]|^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(auth.apiBaseUrl)) throw new Error('store.json: auth.apiBaseUrl must start with https://');
if (auth && /\/api$/.test(auth.apiBaseUrl)) throw new Error('store.json: leave /api off the end of auth.apiBaseUrl');
for (const k of ['authDomain', 'projectId', 'appId']) if (auth && !auth.firebase[k]) throw new Error('store.json: auth.firebase.' + k + ' is missing');

/* Stock: only ever what products.json says. A jersey with no stock details gets no stock label. */
const STOCK = ['in_stock', 'low_stock', 'out_of_stock'];
function stock(p) {
  const bySize = p.stockBySize || {};
  for (const [s, v] of Object.entries(bySize)) if (!store.sizes.includes(s) || !STOCK.includes(v)) throw new Error(p.name + ': stockBySize "' + s + '": "' + v + '" needs a listed size and one of ' + STOCK.join(', '));
  if (p.stockStatus && !STOCK.includes(p.stockStatus)) throw new Error(p.name + ': stockStatus must be one of ' + STOCK.join(', '));
  const at = v => store.sizes.filter(s => bySize[s] === v), out = store.sizes.filter(s => bySize[s] === 'out_of_stock' || (p.soldOutSizes || []).includes(s));
  const soldOut = Boolean(p.soldOut) || p.stockStatus === 'out_of_stock' || out.length === store.sizes.length;
  return { soldOut, soldOutSizes: out.length && !soldOut ? out : undefined, lowSizes: soldOut || !at('low_stock').length ? undefined : at('low_stock'), stockStatus: soldOut ? 'out_of_stock' : p.stockStatus };
}

const products = readJSON('products.json').map(p => ({
  ...p,
  ...stock(p),
  price: p.price ?? store.defaultPrice,
  version: p.version ?? store.version,
  path: 'jerseys/' + p.slug + '/',
  url: site + 'jerseys/' + p.slug + '/',
  photos: (p.images || []).map(src => manifest[src]).filter(Boolean)
}));
const slugs = new Set();
for (const p of products) {
  if (!p.slug || !p.name || !p.category) throw new Error('Product ' + p.id + ' needs a slug, name and category');
  if (slugs.has(p.slug)) throw new Error('Two products share the slug ' + p.slug);
  if (!store.categories.some(c => c.name === p.category)) throw new Error(p.name + ': category "' + p.category + '" is not in store.json');
  slugs.add(p.slug);
}
const coupons = readJSON('coupons.json');
for (const c of coupons) {
  const bad = !/^[A-Z0-9][A-Z0-9_-]{1,23}$/.test(c.code || '') ? 'code must be 2 to 24 capital letters, numbers, - or _'
    : coupons.filter(x => x.code === c.code).length > 1 ? 'code is listed twice'
    : !['percent', 'fixed'].includes(c.type) ? 'type must be "percent" or "fixed"'
    : !(c.value > 0 || (c.value === 0 && c.creatorCode)) || (c.type === 'percent' && c.value > 100) ? 'value is out of range'
    : [c.startsAt, c.expiresAt].some(d => d && Number.isNaN(moment(d))) ? 'dates must look like 2027-01-31'
    : c.categories?.some(n => !store.categories.some(x => x.name === n)) ? 'categories must match store.json'
    : c.productIds?.some(id => !products.some(p => p.id === id)) ? 'productIds must match products.json' : '';
  if (bad) throw new Error('Coupon ' + (c.code || '(no code)') + ': ' + bad);
}
const byId = id => products.find(p => p.id === id);
const categories = store.categories.map(c => ({ ...c, items: products.filter(p => p.category === c.name) })).filter(c => c.items.length);
const teams = [...new Set(products.map(p => p.team))].map(name => ({ name, items: products.filter(p => p.team === name) }));
const priceText = items => { const a = items.map(p => p.price), lo = Math.min(...a), hi = Math.max(...a); return lo === hi ? money(lo) : 'from ' + money(lo); };
// With EXEQRA on, the browser also updates prices quoted in a sentence. The key is a category name, or empty for the whole shop.
const livePrice = (html, items, key = '') => exeqra ? html.replace(priceText(items), text => '<span data-prices="' + esc(key) + '">' + text + '</span>') : html;
const count = n => n + (n === 1 ? ' jersey' : ' jerseys');
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
const sizeRange = store.sizes[0] + ' to ' + store.sizes.at(-1);
const terms = p => normalise([p.name, p.team, p.category, p.season, p.kit, p.colour, (store.teamAliases[p.team] || []).join(' '), p.category === 'Football' && !p.kit ? 'home' : ''].join(' '));

/* Pieces --------------------------------------------------------------- */

function img(root, p, { sizes, eager = false, alt, photo = p.photos[0], extra = '' }) {
  if (!photo) return '<div class="no-photo" role="img" aria-label="' + esc(p.name) + ', photo coming soon"><span>' + esc(initials(p.name)) + '</span></div>';
  const own = photo;
  if (photo.cut) photo = photo.cut; // the jersey on a transparent background, so it sits on the page's own colour
  const src = w => root + photo.base + '-' + w + '.webp';
  const cls = [own.cut ? 'cut' : '', own.cut?.bleed ? 'bleed' : '', extra].filter(Boolean).join(' ');
  const mid = photo.widths.find(w => w >= 800) || photo.widths.at(-1);
  return '<img src="' + src(mid) + '" srcset="' + photo.widths.map(w => src(w) + ' ' + w + 'w').join(', ') + '" sizes="' + sizes + '" width="' + photo.width + '" height="' + photo.height +
    '" alt="' + esc(alt ?? p.name + ' jersey') + '" data-initials="' + esc(initials(p.name)) + '"' + (eager ? (eager === 'soft' ? '' : ' fetchpriority="high"') : ' loading="lazy" decoding="async"') + (cls ? ' class="' + cls + '"' : '') + '>';
}

function card(root, p, { sizes = '(min-width:1000px) 26vw, (min-width:700px) 33vw, 50vw', heading = 'h2', eager = false } = {}) {
  const second = p.photos[1];
  return '<article class="card' + (p.soldOut ? ' is-out' : '') + '" data-id="' + p.id + '" data-team="' + esc(p.team) + '" data-kit="' + esc(p.kit || '') + '" data-season="' + esc(p.season || '') + '" data-colour="' + esc(p.colour || '') + '" data-price="' + p.price +
    '" data-size="' + esc(p.soldOut ? '' : store.sizes.filter(s => !(p.soldOutSizes || []).includes(s)).join('|')) + '" data-name="' + esc(p.name) + '" data-terms="' + esc(terms(p)) + '">' +
    '<div class="card-photo">' + img(root, p, { sizes, eager }) + (second ? img(root, p, { sizes, photo: second, alt: '', extra: 'alt' }) : '') +
    flagHTML(p) + saveButton(p) + '</div>' +
    '<div class="card-text">' + (p.version ? '<p class="card-version">' + esc(p.version) + '</p>' : '') + '<' + heading + '><a href="' + root + p.path + '">' + esc(p.name) + '</a></' + heading + '>' +
    (p.colour ? '<p class="card-meta">' + esc(p.colour) + '</p>' : '') + '</div>' +
    '<div class="card-buy"><p class="card-price">' + priceHTML(p) + '</p><button type="button" class="card-order" data-quick="' + p.id + '" data-href="' + root + p.path + '"><span>' + (p.soldOut ? 'View jersey' : 'Order now') + '<span class="sr">, ' + esc(p.name) + '</span></span>' + icon.arrow + '</button></div></article>';
}

const icon = {
  arrow: '<svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6"/></svg>',
  filter: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h10M19 7h2M3 17h2M11 17h10"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg>',
  sort: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M4.5 15.5 8 19l3.5-3.5M16 19V5M12.5 8.5 16 5l3.5 3.5"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>',
  chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 11.8a8.5 8.5 0 0 1-12.6 7.4L3 20.5l1.3-4.7a8.5 8.5 0 1 1 16.2-4Z"/><path class="fill" d="M8.7 8.2c.2-.5.4-.5.7-.5h.5c.2 0 .3.100.4.4l.7 1.6c.1.200.1.4-.1.6l-.5.6c-.2.2-.2.4 0 .600.5.9 1.2 1.6 2.1 2.100.2.100.4.100.6-.1l.7-.8c.2-.2.4-.2.6-.1l1.5.7c.3.100.4.200.4.4 0 .3-.2 1.1-.7 1.5-.5.5-1.200.7-2 .5-1.1-.2-2.4-.9-3.6-2.1-1.3-1.2-2.1-2.6-2.3-3.7-.2-.8 0-1.5.5-2Z"/></svg>',
  heart,
  bag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 8h15l1 12.5h-17Z"/><path d="M8.5 10.5V7a3.5 3.5 0 0 1 7 0v3.5"/></svg>',
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h18M3 16h18"/></svg>',
  chevron: '<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9.5 6 6 6-6"/></svg>',
  check: '<svg class="check" viewBox="0 0 24 24" aria-hidden="true"><path d="m4.500 12.500 5 5 10-11"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19"/></svg>'
};
const closeBtn = label => '<button type="button" class="icon" data-close aria-label="' + label + '">' + icon.close + '</button>';
const generalChat = waLink(store.whatsappNumber, 'Hi! I have a question about your jerseys.');

function shell({ path: pagePath, root = '../'.repeat(pagePath.split('/').length - 1), title, description, main, jsonld = [], image = 'assets/share.jpg', type = 'website', listing = false, script = '', noindex = false, active = '', section = '', preload = '' }) {
  const canonical = site + pagePath;
  const nav = cls => [...categories.map(c => [c.slug + '/', c.label]), ['jerseys/', 'All jerseys']].map(([href, label]) => '<a href="' + root + href + '"' + (active === href ? ' aria-current="page"' : section === href ? ' aria-current="true"' : '') + (cls ? ' class="' + cls + '"' : '') + '>' + label + '</a>').join('');
  return '<!DOCTYPE html>\n<html lang="en-IN" data-root="' + root + '">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n' +
    '<title>' + esc(title) + '</title>\n<meta name="description" content="' + esc(description) + '">\n' +
    (noindex ? '<meta name="robots" content="noindex">\n' : '<link rel="canonical" href="' + canonical + '">\n') +
    '<meta property="og:site_name" content="' + esc(store.brandName) + '">\n<meta property="og:type" content="' + type + '">\n<meta property="og:title" content="' + esc(title) + '">\n<meta property="og:description" content="' + esc(description) + '">\n<meta property="og:url" content="' + canonical + '">\n<meta property="og:image" content="' + site + image + '">\n<meta property="og:locale" content="en_IN">\n<meta name="twitter:card" content="summary_large_image">\n' +
    '<meta name="theme-color" content="#100f0d">\n<link rel="icon" href="' + root + 'assets/icon.svg" type="image/svg+xml">\n<link rel="apple-touch-icon" href="' + root + 'assets/icon-180.png">\n' +
    '<link rel="preload" href="' + root + 'assets/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>\n' + preload +
    '<link rel="stylesheet" href="' + root + version('css/style.css') + '">\n<script type="importmap">' + JSON.stringify({ imports: Object.fromEntries([...SCRIPTS, ...LIVE_SCRIPTS, ...(auth ? AUTH_SCRIPTS : [])].map(n => [(root || './') + 'js/' + n + '.js', (root || './') + version('js/' + n + '.js')])) }) + '<\/script>\n' + (exeqra ? '<script type="application/json" id="exeqra">' + JSON.stringify(exeqra).replace(/</g, '\\u003c') + '<\/script>\n<link rel="preconnect" href="' + esc(new URL(exeqra.baseUrl).origin) + '" crossorigin>\n' : '') + (auth ? '<script type="application/json" id="auth">' + JSON.stringify(auth).replace(/</g, '\\u003c') + '<\/script>\n' : '') + [...SCRIPTS, ...(exeqra ? LIVE_SCRIPTS : [])].map(n => '<link rel="modulepreload" href="' + root + version('js/' + n + '.js') + '">\n').join('') + '<script type="module" src="' + root + version('js/script.js') + '"><\/script>\n' +
    (script ? '<script type="module" src="' + root + version('js/' + script + '.js') + '"><\/script>\n' : '') +
    (listing ? '<script type="module" src="' + root + version('js/listing.js') + '"><\/script>\n' : '') +
    jsonld.map(d => '<script type="application/ld+json">' + JSON.stringify({ '@context': 'https://schema.org', ...d }).replace(/</g, '\\u003c') + '<\/script>\n').join('') +
    '</head>\n<body>\n<a class="skip" href="#main">Skip to content</a>\n' +
    '<header class="top"><a class="brand" href="' + (root || './') + '" aria-label="' + esc(store.brandName) + ' home">RELICZ<span>99</span></a>' +
    '<nav class="top-nav" aria-label="Main">' + nav() + '</nav>' +
    '<div class="top-actions"><a class="search-open" href="' + root + 'jerseys/" data-open="search" role="button" aria-label="Search">' + icon.search + '<span>Search</span></a>' +
    '<a class="icon top-chat" href="' + esc(generalChat) + '" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">' + icon.chat + '</a>' +
    '<button type="button" class="icon top-saved" data-open="wishlist" aria-label="Saved jerseys">' + icon.heart + '<span class="badge" data-badge="wishlist" aria-hidden="true"></span></button>' +
    '<button type="button" class="icon top-bag" data-open="cart" aria-label="Bag">' + icon.bag + '<span class="badge" data-badge="cart" aria-hidden="true"></span></button>' +
    '<button type="button" class="icon menu-open" data-open="menu" aria-label="Menu">' + icon.menu + '</button></div></header>\n' +
    '<main id="main">\n' + main + '\n</main>\n' +
    '<footer class="foot"><div class="foot-grid"><div class="foot-brand"><a class="brand" href="' + (root || './') + '">RELICZ<span>99</span></a><p>Player Version football, cricket and Formula 1 jerseys, ordered directly on WhatsApp.</p></div>' +
    '<nav aria-label="Shop"><h2>Shop</h2>' + nav() + '</nav>' +
    '<nav aria-label="Help"><h2>Help</h2><a href="' + root + 'help/#ordering">How to order</a><a href="' + root + 'help/#versions-explained">Player vs Fan Version</a><a href="' + root + 'help/#sizing">Sizes</a><a href="' + root + 'help/#delivery">Delivery and returns</a><a href="' + root + 'help/#privacy">Privacy</a><a href="' + root + 'help/#about">About</a><a href="' + root + 'account/"' + (active === 'account/' ? ' aria-current="page"' : '') + '>Account and rewards</a></nav>' +
    '<div><h2>Talk to us</h2><a href="' + esc(generalChat) + '" target="_blank" rel="noopener">WhatsApp ' + esc(store.whatsappDisplay) + '</a><a href="' + esc(store.instagramUrl) + '" target="_blank" rel="noopener">Instagram ' + esc(store.instagramHandle) + '</a></div></div>' +
    (pagePath ? '' : '<p class="foot-mark" aria-hidden="true">RELICZ<span>99</span></p>') + '<p class="foot-end">© ' + new Date().getFullYear() + ' ' + esc(store.brandName) + '</p></footer>\n' +
    '<dialog id="menu" class="sheet menu" aria-label="Menu"><div class="sheet-head"><span class="brand">RELICZ<span>99</span></span>' + closeBtn('Close menu') + '</div><div class="menu-body"><nav aria-label="Mobile">' + [...categories.map(c => [c.slug + '/', c.label, c.items.length]), ['jerseys/', 'All jerseys', products.length]].map(([href, label, n]) => '<a href="' + root + href + '"' + (active === href ? ' aria-current="page"' : section === href ? ' aria-current="true"' : '') + '>' + label + '<span>' + n + '<span class="sr"> jerseys</span></span></a>').join('') + '</nav>' +
    '<h2>Teams</h2><div class="chips strip">' + teams.map(t => '<a class="chip" href="' + teamHref(root, t) + '">' + esc(t.name) + '</a>').join('') + '</div>' +
    '<ul class="menu-help"><li><button type="button" data-open="wishlist">Saved jerseys<span class="badge" data-badge="wishlist"></span></button></li><li><button type="button" data-open="cart">Bag<span class="badge" data-badge="cart"></span></button></li><li><a href="' + root + 'account/">Account and rewards</a></li><li><a href="' + root + 'help/#ordering">How to order</a></li><li><button type="button" data-versions>Player vs Fan Version</button></li><li><button type="button" data-size-guide>Size guide</button></li><li><a href="' + root + 'help/#delivery">Delivery and returns</a></li><li><a href="' + esc(store.instagramUrl) + '" target="_blank" rel="noopener">Instagram ' + esc(store.instagramHandle) + '</a></li></ul></div>' +
    '<div class="menu-foot"><a class="btn btn-full" href="' + esc(generalChat) + '" target="_blank" rel="noopener">' + icon.chat + 'Chat on WhatsApp</a></div></dialog>\n' +
    '<dialog id="search" class="sheet search" aria-label="Search jerseys"><form action="' + root + 'jerseys/" role="search"><label class="sr" for="q">Search by team, country or colour</label>' + icon.search + '<input id="q" name="q" type="search" placeholder="Team, country or colour" autocomplete="off" enterkeyhint="search">' + closeBtn('Close search') + '</form><div class="search-body"><p class="search-status" role="status" data-search-status></p><ul class="results" data-search-results></ul><div data-search-teams><h2>Teams</h2><div class="chips">' +
    teams.map(t => '<a class="chip" href="' + teamHref(root, t) + '">' + esc(t.name) + '</a>').join('') + '</div></div></div><p class="search-ask">Can’t see your team or kit? <a class="link" data-search-ask target="_blank" rel="noopener" href="' + esc(waLink(store.whatsappNumber, requestMessage())) + '">' + requestLabel() + '</a></p></dialog>\n' +
    bagDrawer(root) + savedDrawer(root) + sizeGuide() + versionsDialog() + '<dialog id="quick" class="quick-view" aria-labelledby="quick-title"><div data-quick-body></div>' + closeBtn('Close quick order') + '</dialog>\n</body>\n</html>\n';
}
const teamHref = (root, t) => root + (t.items.length === 1 ? t.items[0].path : 'jerseys/?team=' + encodeURIComponent(t.name));

/* Bag and saved jerseys: js/cart.js and js/wishlist.js fill these in */
const drawerHead = (id, title, count = '') => '<div class="drawer-head"><h2 id="' + id + '-title">' + title + count + '</h2>' + closeBtn('Close ' + title.toLowerCase()) + '</div>';
const bagDrawer = root => '<dialog id="cart" class="sheet drawer" aria-labelledby="cart-title">' + drawerHead('cart', 'Your bag', ' <span class="picked" data-bag-count></span>') +
  '<div class="drawer-body"><p class="sr" role="status" data-bag-status></p><p class="drawer-error" role="alert" data-bag-error></p><ul class="lines" data-bag-lines></ul>' +
  '<div class="drawer-empty" data-bag-empty><p class="drawer-title">Nothing here yet</p><p>Add jerseys from any page and send them in one WhatsApp message.</p><div class="ctas"><a class="btn" href="' + root + 'jerseys/">Shop jerseys</a><button type="button" class="btn btn-line" data-open="wishlist">Saved jerseys</button></div></div>' +
  '<div class="bag-extras" data-bag-extras hidden><div class="froms" data-from></div>' +
  '<details class="extra" data-promo-box><summary>Promo or creator code</summary><ul class="codes" data-codes></ul><div class="promo-gate" data-promo-gate><p data-promo-gate-text>Sign in to apply coupon codes.</p><a class="btn btn-line" data-promo-sign-in href="' + root + 'account/">Sign in</a></div><form class="promo" data-promo novalidate hidden><label class="sr" for="promo-code">Promo or creator code</label><input id="promo-code" name="code" placeholder="Enter code" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" aria-describedby="promo-error"><button class="btn">Apply</button><p class="error" id="promo-error" data-error="code" role="alert"></p></form></details>' +
  '<details class="extra"><summary>Save it for later or get a reminder</summary><form class="later" data-later novalidate><p>Your bag stays in this browser until you empty it. If you’d like a nudge, ask us on WhatsApp. We only message you if you send this.</p><label for="later-contact">Remind me on another number or email <span>(optional)</span></label><input id="later-contact" name="contact" maxlength="80" autocomplete="off" aria-describedby="later-error"><p class="error" id="later-error" data-error="contact" role="alert"></p><a class="btn btn-line btn-full" data-later-send target="_blank" rel="noopener" href="' + esc(generalChat) + '">Ask for a reminder on WhatsApp</a></form></details></div></div>' +
  '<div class="drawer-foot" data-bag-foot hidden><dl class="sums"><div><dt>Subtotal</dt><dd data-sum="subtotal"></dd></div><div class="savings" data-sum-row="savings"><dt>You save</dt><dd data-sum="savings"></dd></div><div class="sum-total"><dt>Estimated total</dt><dd data-sum="total"></dd></div></dl>' +
  '<a class="btn btn-gold btn-full" data-bag-order target="_blank" rel="noopener" href="' + esc(generalChat) + '">Order bag on WhatsApp</a><p class="fine" data-bag-fine>Nothing is charged here. We confirm availability, delivery and any code on WhatsApp.</p>' +
  '<div class="bag-sent" data-bag-sent role="status" hidden><p><strong>Send the message in WhatsApp to place your enquiry.</strong> Your order is confirmed only when we reply.</p><button type="button" class="link" data-bag-clear>Sent it? Empty the bag</button></div></div></dialog>\n';
const savedDrawer = root => '<dialog id="wishlist" class="sheet drawer" aria-labelledby="wishlist-title">' + drawerHead('wishlist', 'Saved jerseys') +
  '<div class="drawer-body"><p class="drawer-error" role="status" data-saved-status></p><ul class="lines" data-saved-lines></ul><div class="drawer-empty" data-saved-empty><p class="drawer-title">Nothing saved yet</p><p>Press the heart on a jersey to keep it here. It stays in this browser.</p><div class="ctas"><a class="btn" href="' + root + 'jerseys/">Shop jerseys</a></div></div></div></dialog>\n';

function sizeGuide() {
  const chart = store.sizeChart;
  return '<dialog id="size-guide" class="guide" aria-labelledby="guide-title"><div class="guide-head"><h2 id="guide-title">Find your size</h2>' + closeBtn('Close size guide') + '</div>' +
    (chart ? '<table><thead><tr>' + chart.columns.map(c => '<th scope="col">' + esc(c) + '</th>').join('') + '</tr></thead><tbody>' + chart.rows.map(r => '<tr>' + r.map((c, i) => i ? '<td>' + esc(c) + '</td>' : '<th scope="row">' + esc(c) + '</th>').join('') + '</tr>').join('') + '</tbody></table>' : '') +
    '<div class="fit-notice"><p><strong>Player Version jerseys generally have a slimmer, athletic fit.</strong> If you like a more relaxed fit, consider sizing up. Fit varies by manufacturer, season and model.</p><button type="button" class="link" data-versions>Player vs Fan Version</button></div>' +
    '<p>To check, take a shirt that already fits you well and lay it flat.</p>' +
    '<div class="guide-cols"><svg viewBox="0 0 220 210" role="img" aria-label="Shirt laid flat, with chest measured from armpit to armpit and length from collar to hem"><path class="shirt" d="M78 18 34 36 10 88l32 14 12-20v110h112V82l12 20 32-14-24-52-44-18c-8 14-56 14-64 0Z"/><path class="measure" d="M56 92h108M56 86v12M164 86v12M110 30v160M104 190h12M104 30h12"/><text x="66" y="84">Chest</text><text x="118" y="150">Length</text></svg>' +
    '<form data-fit novalidate><div><label for="chest">Chest, armpit to armpit (cm)</label><input id="chest" name="chest" type="number" inputmode="decimal" min="30" max="90" aria-describedby="chest-error"><p class="error" id="chest-error" data-error="chest" role="alert"></p></div>' +
    '<div><label for="hem">Length, collar to hem (cm)</label><input id="hem" name="hem" type="number" inputmode="decimal" min="40" max="110" aria-describedby="hem-error"><p class="error" id="hem-error" data-error="hem" role="alert"></p></div>' +
    '<button class="btn btn-full">Ask which size fits</button><p class="fine">Opens WhatsApp with your measurements filled in.</p></form></div></dialog>\n';
}

/* Player and Fan Version. The same comparison is used on the homepage, the help page and in the dialog. */
const shape = { // outlines only, to show the idea of each fit
  player: '<svg class="fit-shape" viewBox="0 0 200 180" aria-hidden="true"><path d="M76 14 42 28 22 74l24 12 13-20c4 26 6 48 2 104h78c-4-56-2-78 2-104l13 20 24-12-20-46-34-14c-10 13-38 13-48 0Z"/></svg>',
  fan: '<svg class="fit-shape" viewBox="0 0 200 180" aria-hidden="true"><path d="M74 14 34 28 6 82l28 16 14-20v92h104V78l14 20 28-16-28-54-40-14c-10 13-42 13-52 0Z"/></svg>'
};
const comparison = (h, note = true) => '<div class="versus">' + [
  ['Player Version', 'player', [['Fit', 'Slimmer and athletic, designed around an athletic silhouette.'], ['Build', 'Lightweight, performance-oriented construction.'], ['Design', 'Match-inspired design and detailing.']]],
  ['Fan Version', 'fan', [['Fit', 'Generally more relaxed.'], ['Build', 'Typically different fabric and construction.'], ['Design', 'Made mainly for supporters and everyday wear.']]]
].map(([name, cls, rows]) => '<div class="versus-col ' + cls + '"><' + h + '>' + name + '</' + h + '>' + shape[cls] + '<dl>' + rows.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl></div>').join('') + '</div>' + (note ? versusNote : '');
const versusNote = '<div class="versus-note"><p>These are general differences. Specifications vary by manufacturer, season and model.</p><p><strong>Player Version describes a style of jersey, not who made it.</strong> Some are authenticated by the manufacturer. Others are made independently and inspired by the Player Version design. Ask us which applies before you order.</p></div>';
const versionsDialog = () => '<dialog id="versions" class="guide versions" aria-labelledby="versions-title"><div class="guide-head"><h2 id="versions-title">Player vs Fan Version</h2>' + closeBtn('Close comparison') + '</div>' + comparison('h3') +
  '<div class="ctas"><button type="button" class="btn" data-size-guide>Find your size</button><a class="btn btn-line" target="_blank" rel="noopener" href="' + esc(waLink(store.whatsappNumber, 'Hi! I have a question about Player Version jerseys.')) + '">Ask on WhatsApp</a></div></dialog>\n';

const crumbs = (root, items) => '<nav class="crumbs" aria-label="Breadcrumb"><ol>' + items.map(([label, href], i) => '<li>' + (i < items.length - 1 ? '<a href="' + root + href + '">' + esc(label) + '</a>' : '<span aria-current="page">' + esc(label) + '</span>') + '</li>').join('') + '</ol></nav>';
const crumbLD = items => ({ '@type': 'BreadcrumbList', itemListElement: items.map(([name, href], i) => ({ '@type': 'ListItem', position: i + 1, name, item: site + href })) });
const itemListLD = (name, items) => ({ '@type': 'ItemList', name, numberOfItems: items.length, itemListElement: items.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: p.url, name: p.name })) });

const pages = [];
const add = (file, html, indexed = true) => { pages.push({ file, indexed }); const f = path.join(OUT, file, file.endsWith('.html') ? '' : 'index.html'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, html); };

/* Sign-in pieces ------------------------------------------------------- */
function field(id, name, label, attrs, { note = '', tag = 'input', before = '' } = {}) {
  const control = '<' + tag + ' id="' + id + '" name="' + name + '" aria-describedby="' + id + '-error" ' + attrs + '>' + (tag === 'textarea' ? '</textarea>' : '');
  return '<div class="field"><label for="' + id + '">' + label + (note ? ' <span>' + note + '</span>' : '') + '</label>' + (before ? '<div class="with-prefix">' + before + control + '</div>' : control) + '<p class="error" id="' + id + '-error" data-error="' + name + '" role="alert"></p></div>';
}
const plus91 = '<span data-prefix>+91</span>';
const googleMark = '<svg class="google-mark" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

const memberArea = () => '<section class="member" data-member aria-label="Your account">' +
  '<div class="member-wait" data-member-state="loading"><p role="status" data-load-words>Checking whether you’re signed in…</p><p class="error" role="alert" data-say="load"></p><button type="button" class="btn btn-line" data-load-again hidden>Try again</button><noscript><p>Turn on JavaScript to sign in.</p></noscript></div>' +
  '<div class="signin" data-member-state="out" hidden><div class="signin-why"><h2 class="big" tabindex="-1">Sign in</h2><p>Save your delivery details and see your orders. If you’re new, signing in makes your account.</p><p class="signin-next" data-next-note hidden>We’ll take you back to the jersey so you can write your review.</p><p role="status" data-say="out"></p></div>' +
    '<div class="signin-ways"><button type="button" class="btn btn-line btn-full" data-google>' + googleMark + '<span data-label>Continue with Google</span></button><p class="error" role="alert" data-say="google"></p>' +
    '<div class="pick-tabs" role="group" aria-label="Or sign in with"><button type="button" data-way="email" aria-pressed="true">Email link</button><button type="button" data-way="phone" aria-pressed="false">Phone</button></div>' +
    '<div data-way-panel="email"><form data-email-form novalidate><p data-email-help>We’ll email you a link that signs you in. No password needed.</p>' + field('in-email', 'email', 'Email', 'type="email" autocomplete="email" inputmode="email" maxlength="254"') + '<button class="btn btn-gold btn-full">Email me a link</button></form>' +
      '<div class="signin-sent" data-link-sent tabindex="-1" hidden><p><strong>Check your email.</strong> We sent a sign-in link to <span data-sent-to></span>. Open it on this device. If you don’t see it, look in spam.</p><button type="button" class="link" data-link-again>Use another email or send again</button></div></div>' +
    '<div data-way-panel="phone" hidden><form data-phone-form novalidate><p>We’ll text you a 6-digit code. Your operator’s SMS charges may apply.</p>' + field('in-phone', 'phone', 'Mobile number', 'type="tel" autocomplete="tel" maxlength="20"', { before: plus91 }) + '<button class="btn btn-gold btn-full">Text me a code</button></form>' +
      '<form data-code-form novalidate hidden><p>Enter the code we sent to <strong data-code-to></strong>.</p>' + field('in-code', 'code', '6-digit code', 'type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7"') + '<p class="error" role="alert" data-say="code"></p><button class="btn btn-gold btn-full">Sign in</button><div class="signin-more"><button type="button" class="link" data-code-again>Send again</button><button type="button" class="link" data-code-back>Use another number</button></div></form><div data-robot-check></div></div>' +
    '<p class="fine">Sign-in is run by Google’s Firebase. <a href="../help/#privacy">How we use your details</a></p></div></div>' +
  '<div class="account" data-member-state="in" hidden><div class="account-top"><div><h2 class="big" tabindex="-1" data-hello>Your account</h2><p>Signed in as <strong data-signed-in-as></strong></p></div><button type="button" class="btn btn-line" data-sign-out>Sign out</button></div>' +
    '<div class="account-cols"><div><h3>My profile</h3><form data-profile novalidate>' + field('me-name', 'full_name', 'Full name', 'type="text" autocomplete="name" maxlength="100"') + field('me-phone', 'phone', 'Mobile number', 'type="tel" autocomplete="tel" maxlength="20"', { before: plus91 }) + field('me-address', 'default_shipping_address', 'Delivery address', 'rows="4" autocomplete="street-address" maxlength="500"', { tag: 'textarea', note: 'with PIN code' }) +
      '<p class="error" role="alert" data-say="profile"></p><div class="save-row"><button class="btn btn-gold">Save details</button><p role="status" data-say="saved"></p></div></form></div>' +
    '<div><h3>My orders</h3><div data-my-orders></div></div></div></div></section>';

const scale = (name, label, low, high) => '<fieldset class="scale"><legend>' + label + ' <span>optional</span></legend><div class="size-row">' + [1, 2, 3, 4, 5].map(n => '<label class="size"><input type="radio" name="' + name + '" value="' + n + '"><span>' + n + '</span></label>').join('') + '</div><p class="scale-ends"><span>' + low + '</span><span>' + high + '</span></p><p class="error" role="alert" data-error="' + name + '"></p></fieldset>';
const writeReview = root => '<div class="write" id="write-review" data-review-write hidden>' +
  '<p role="status" data-write-state="loading">Checking whether you’re signed in…</p>' +
  '<div data-write-state="failed" hidden><p>Sign-in couldn’t load. Check your internet.</p><button type="button" class="link" data-write-retry>Try again</button></div>' +
  '<div data-write-state="out" hidden><h3>Sign in to write a review</h3><p>We check reviews against orders, so we need to know it’s you. You’ll come straight back here.</p><a class="btn btn-gold" data-write-sign-in href="' + root + 'account/">Sign in</a></div>' +
  '<form data-write-state="form" novalidate hidden><h3>Write a review</h3><p>If we find a delivered order for this jersey on your account, your review is marked Verified buyer.</p>' +
    '<fieldset class="rate"><legend>Your rating</legend><div class="rate-stars">' + [1, 2, 3, 4, 5].map(n => '<label><input type="radio" name="rating" value="' + n + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.600l2.900 6.100 6.600.9-4.800 4.600 1.200 6.600L12 17.600l-5.900 3.200 1.200-6.600L2.500 9.600l6.600-.9z"/></svg><span class="sr">' + n + (n === 1 ? ' star' : ' stars') + '</span></label>').join('') + '</div><p class="error" role="alert" data-error="rating"></p></fieldset>' +
    '<div class="scales">' + scale('fit_rating', 'Fit', 'Poor', 'Great') + scale('quality_rating', 'Quality', 'Poor', 'Great') + '</div>' +
    '<div class="field"><label for="rv-size">Size you bought <span>optional</span></label><select id="rv-size" name="purchased_size"><option value="">Choose a size</option>' + store.sizes.map(s => '<option>' + esc(s) + '</option>').join('') + '</select><p class="error" role="alert" data-error="purchased_size"></p></div>' +
    field('rv-title', 'review_title', 'Title', 'type="text" maxlength="120"', { note: 'optional' }) + field('rv-text', 'review_text', 'Your review', 'rows="5" maxlength="3000"', { tag: 'textarea', note: 'optional' }) + '<p class="fine" role="status" data-count></p>' +
    '<label class="agree"><input type="checkbox" name="display_consent"><span>Show my review on this site with my first name and last initial.</span></label>' +
    '<p class="error" role="alert" data-error="form"></p><div class="save-row"><button type="submit" class="btn btn-gold">Send review</button><button type="button" class="btn btn-line" data-write-close>Close</button></div></form>' +
  '<div class="write-done" data-write-state="done" tabindex="-1" hidden><h3>Submitted for review. Thank you!</h3><p data-write-public></p><p data-write-verified hidden>We matched it to your order, so it’ll carry the Verified buyer mark.</p></div></div>';

/* Home ------------------------------------------------------------------ */
{
  const hero = store.hero.map(byId).filter(Boolean);
  const football = categories.find(c => c.name === 'Football'), cricket = categories.find(c => c.name === 'Cricket');
  const away = products.filter(p => p.kit === store.awayRail);
  const season = football ? football.items.filter(p => p.kit !== store.awayRail).slice(0, 5) : [];
  const built = byId(store.versionPhoto);
  const priceLines = [...new Set(products.map(p => p.price))].sort((a, b) => a - b).map(price => list(categories.filter(c => c.items.some(p => p.price === price)).map((c, i) => i && c.label === 'Cricket' ? 'cricket' : c.label)) + ' jerseys are ' + money(price));
  const sample = hero[2] || products[0];
  const main =
  '<section class="hero" id="home"><h1>Wear <br>your game</h1><div class="lineup">' + hero.map((p, i) => '<a href="' + p.path + '" class="n' + i + '">' + img('', p, { sizes: i === 2 ? '(min-width:900px) 27vw, (min-width:700px) 42vw, 77vw' : '(min-width:900px) 24vw, (min-width:700px) 37vw, 62vw', eager: i === 2 || ((i === 1 || i === 3) && 'soft'), alt: p.name + ' jersey' }) + '<span>' + esc(p.name) + '</span></a>').join('') + '</div>' +
  '<div class="hero-row"><p>Player Version jerseys for football, cricket and Formula 1, ' + livePrice(priceText(products), products) + '. Pick your size and order on WhatsApp.</p><div class="ctas"><a class="btn btn-gold" href="jerseys/">Shop jerseys' + icon.arrow + '</a><a class="btn btn-ghost" href="#collections" data-scroll>Explore collections</a></div></div></section>\n' +

  '<section class="block" id="collections" tabindex="-1"><h2 class="big">Shop by sport</h2><div class="sports">' + categories.map(c => { const p = byId(c.cover) || c.items[0]; return '<a class="sport ' + c.slug + '" id="' + c.slug + '" href="' + c.slug + '/"><div class="sport-text"><h3>' + esc(c.label) + '</h3><p>' + count(c.items.length) + ', ' + livePrice(priceText(c.items), c.items, c.name) + '</p></div><div class="sport-photo">' + img('', p, { sizes: '(min-width:700px) 45vw, 100vw', alt: '' }) + '</div>' + icon.arrow + '</a>'; }).join('') + '</div></section>\n' +

  (season.length ? '<section class="block season" id="collection"><div class="head"><h2 class="big">26/27 club jerseys</h2><a class="more" href="football/">See all ' + football.items.length + icon.arrow + '</a></div><div class="grid lead">' + season.map((p, i) => card('', p, { heading: 'h3', sizes: i ? '(min-width:900px) 24vw, 50vw' : '(min-width:900px) 46vw, 100vw' })).join('') + '</div></section>\n' : '') +

  (exeqra ? '<section class="picks" data-picks aria-label="Picked for you to browse" hidden><div class="head"><div class="pick-tabs" data-pick-tabs role="group" aria-label="Choose a list"></div><div class="rail-nav"><button type="button" class="icon" data-rail="-1" aria-label="Previous jerseys" disabled>' + icon.arrow + '</button><button type="button" class="icon" data-rail="1" aria-label="Next jerseys">' + icon.arrow + '</button></div></div><div class="rail strip" tabindex="0" role="region" aria-label="Jerseys, scrolls sideways"></div></section>\n' : '') +

  '<section class="built" aria-labelledby="built-title"><h2 id="built-title">Player Version. <br><span>Built different.</span></h2>' +
  (built ? '<a class="built-photo" href="' + built.path + '">' + img('', built, { sizes: '(min-width:900px) 42vw, 100vw' }) + '</a>' : '') +
  '<div class="built-text"><p>' + esc(store.brandName) + ' specialises in Player Version jerseys. They generally have a slimmer, athletic cut than Fan Versions, with lightweight construction and match-inspired details.</p><a class="btn btn-gold caps" href="#player-vs-fan" data-scroll>Understand the difference' + icon.arrow + '</a></div></section>\n' +

  '<section class="block compare" id="player-vs-fan" tabindex="-1" aria-labelledby="pvf-title"><div class="compare-text"><h2 class="big" id="pvf-title">Player vs Fan Version</h2>' + versusNote + '<button type="button" class="btn btn-line" data-size-guide>Find your size</button></div>' + comparison('h3', false) + '</section>\n' +

  (cricket ? '<section class="india" aria-labelledby="india-title"><div class="india-text"><h2 class="big" id="india-title">One India, ' + (cricket.items.length === 3 ? 'three formats' : 'every format') + '</h2><ul>' + cricket.items.map(p => '<li><a href="' + p.path + '"><span>' + esc(p.kit || p.name) + '</span><span data-price-of="' + p.id + '">' + money(p.price) + '</span>' + icon.arrow + '</a></li>').join('') + '</ul></div><div class="india-photos">' + cricket.items.map(p => '<a class="' + (p.photos[0]?.cut?.bleed ? 'back' : 'front') + '" href="' + p.path + '" tabindex="-1">' + img('', p, { sizes: '(min-width:900px) 32vw, 60vw' }) + '</a>').join('') + '</div></section>\n' : '') +

  (away.length ? '<section class="away" aria-labelledby="away-title"><div class="away-text"><h2 class="big" id="away-title">Away days</h2><a class="more" href="jerseys/?kit=' + store.awayRail + '">See all ' + away.length + icon.arrow + '</a><div class="rail-nav"><button type="button" class="icon" data-rail="-1" aria-label="Previous jerseys" disabled>' + icon.arrow + '</button><button type="button" class="icon" data-rail="1" aria-label="Next jerseys">' + icon.arrow + '</button></div></div><div class="rail strip" tabindex="0" role="region" aria-label="Away jerseys, scrolls sideways">' + away.map(p => card('', p, { heading: 'h3', sizes: '(min-width:1100px) 25vw, (min-width:700px) 34vw, 68vw' })).join('') + '</div></section>\n' : '') +

  '<section class="teams" id="teams" aria-labelledby="teams-title"><div class="teams-list"><h2 id="teams-title">Find your team</h2><ul>' + teams.map((t, i) => '<li><a href="' + teamHref('', t) + '" data-team-photo="' + i + '">' + esc(t.name) + '</a></li>').join('') + '</ul></div><div class="teams-photo" aria-hidden="true">' + teams.map((t, i) => '<div data-photo="' + i + '"' + (i ? '' : ' class="on"') + '>' + img('', t.items[0], { sizes: '34vw', alt: '' }) + '</div>').join('') + '</div></section>\n' +

  '<section class="block how" id="how"><div class="how-text"><h2 class="big">Order in one message</h2><ol><li><h3>Pick a jersey and size</h3><p>Every jersey is listed in sizes ' + sizeRange + '.</p></li><li><h3>Send it on WhatsApp</h3><p>Your order is already typed out. Just press send.</p></li><li><h3>Talk to the store</h3><p>We reply on ' + esc(store.whatsappDisplay) + ' to confirm availability and the details of your order.</p></li></ol><p class="how-price">' + (exeqra ? categories.map(c => esc(c.label) + ' jerseys are ' + livePrice(priceText(c.items), c.items, c.name)) : priceLines.map(esc)).join('. ') + '.</p></div>' +
  '<figure class="slip"><div class="slip-photo">' + img('', sample, { sizes: '(min-width:1000px) 26vw, 45vw', alt: '' }) + '</div><div class="slip-text"><figcaption>Your message, typed for you</figcaption><p class="slip-name">' + esc(sample.name) + '</p><dl>' +
    [['Size', store.sizes[2] || store.sizes[0]], ['Quantity', 1], ['Price', money(sample.price)], ['Season', sample.season], ['Version', sample.version]].filter(([, v]) => v).map(([k, v]) => '<div><dt>' + k + '</dt><dd' + (exeqra && k === 'Price' ? ' data-price-of="' + sample.id + '"' : '') + '>' + esc(v) + '</dd></div>').join('') + '</dl><p class="slip-note">The jersey’s link is included, so we know exactly which one you want.</p></div></figure></section>\n' +

  '<section class="ask"><div><h2 class="big">Can’t find your jersey?</h2><p>Tell us the team, player or design you want and we’ll help you find it.</p><a class="btn" href="' + esc(waLink(store.whatsappNumber, requestMessage())) + '" target="_blank" rel="noopener">Ask on WhatsApp' + icon.arrow + '</a></div><a class="ask-social" href="' + esc(store.instagramUrl) + '" target="_blank" rel="noopener"><span>Follow us on Instagram</span><strong>' + esc(store.instagramHandle) + '</strong></a></section>';
  add('', shell({ path: '', root: '', title: 'Football, Cricket and F1 Jerseys Online | ' + store.brandName, description: 'Shop Player Version club, India cricket and Mercedes F1 jerseys ' + priceText(products) + '. Sizes ' + sizeRange + '. Choose your jersey and order on WhatsApp.', main,
    jsonld: [{ '@type': 'Organization', '@id': site + '#store', name: store.brandName, url: site, logo: site + 'assets/icon-180.png', sameAs: [store.instagramUrl], contactPoint: { '@type': 'ContactPoint', contactType: 'sales', telephone: '+' + store.whatsappNumber } }, { '@type': 'WebSite', name: store.brandName, url: site, potentialAction: { '@type': 'SearchAction', target: site + 'jerseys/?q={search_term_string}', 'query-input': 'required name=search_term_string' } }] }));
}

/* Listing pages --------------------------------------------------------- */
function facets(items) { // every listing page gets the same sections in the same order; one is left out only when no jersey has that detail
  const count = f => { const n = new Map(); items.forEach(p => f(p).filter(v => v !== '' && v != null).forEach(v => n.set(v, (n.get(v) || 0) + 1))); return [...n]; };
  const byName = (a, b) => String(a[0]).localeCompare(b[0]);
  const colours = p => (p.colour || '').split(' and ').filter(Boolean).map(c => c[0].toUpperCase() + c.slice(1));
  const labelled = items.every(p => p.category !== 'Football' || p.kit); // "Home" would hide home shirts that aren't labelled yet
  const seasons = new Set(products.map(p => p.season).filter(Boolean)), tracksSizes = Boolean(exeqra) || products.some(p => p.soldOut || p.soldOutSizes?.length);
  return [
    ['team', 'Team', count(p => [p.team]).sort(byName)],
    ['kit', 'Kit', count(p => [p.kit]).filter(([k]) => k !== 'Home' || labelled)],
    ['season', 'Season', seasons.size > 1 ? count(p => [p.season]) : []],
    ['colour', 'Colour', count(colours).sort(byName)],
    ['price', 'Price', count(p => [p.price]).sort((a, b) => a[0] - b[0])],
    ['size', 'Size', tracksSizes ? store.sizes.map(s => [s, items.filter(p => !p.soldOut && !(p.soldOutSizes || []).includes(s)).length]) : []]
  ].filter(([, , v]) => v.length);
}
const TEAM_SEARCH_FROM = 6; // a shorter list of teams is quicker to read than to search
const sortOptions = items => [['', 'Featured'], ['new', 'Newest added'], ...(new Set(items.map(p => p.price)).size > 1 ? [['low', 'Price, low to high'], ['high', 'Price, high to low']] : []), ['az', 'Name, A to Z']];
const teamTerms = name => normalise([name, ...(store.teamAliases[name] || [])].join(' '));
function filterGroup([key, label, values]) {
  const find = key === 'team' && values.length >= TEAM_SEARCH_FROM;
  return '<details open data-group="' + key + '"><summary>' + label + '<span class="picked" data-picked></span></summary>' +
    (find ? '<div class="team-find">' + icon.search + '<input type="text" role="searchbox" data-team-find aria-label="Search team" placeholder="Search team" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"><button type="button" class="icon" data-team-clear aria-label="Clear team search" hidden>' + icon.close + '</button></div>' : '') +
    '<div class="opts opts-' + key + (find ? ' bounded" data-bounded' : '"') + '>' + values.map(([v, n]) => '<label' + (find ? ' data-terms="' + esc(teamTerms(v)) + '"' : '') + '><input type="checkbox" name="' + key + '" value="' + esc(v) + '"><span>' + (key === 'price' ? money(v) : esc(v)) + '</span><small>' + n + '</small></label>').join('') + '</div>' +
    (find ? '<p class="no-team" role="status" data-no-team></p><a class="link team-ask" data-team-ask target="_blank" rel="noopener" href="' + esc(waLink(store.whatsappNumber, requestMessage())) + '" hidden>' + requestLabel() + '</a>' : '') + '</details>';
}
function listingPage({ slug, h1, title, description, intro, items, trail, banner, sport = '' }) {
  const root = '../', groups = facets(items);
  const tabs = [['jerseys/', 'All', products.length], ...categories.map(c => [c.slug + '/', c.label, c.items.length])];
  const main = '<div class="list-top"><div class="list-title">' + crumbs(root, trail) + '<h1 class="big">' + esc(h1) + '</h1><p>' + intro + '</p></div>' + (byId(banner) ? '<div class="list-photo" aria-hidden="true">' + img(root, byId(banner), { sizes: '(min-width:700px) 30vw, 50vw', alt: '' }) + '</div>' : '') + '</div>' +
    '<div class="bar"><nav class="tabs strip" aria-label="Sport">' + tabs.map(([href, label, n]) => '<a href="' + root + href + '"' + (href === slug + '/' ? ' aria-current="page"' : '') + '>' + label + ' <span>' + n + '</span></a>').join('') + '</nav>' +
    '<div class="tools"><button type="button" class="filter-open" data-open="filters">' + icon.filter + 'Filter<span class="picked" data-filter-count></span></button>' +
    '<div class="sort" data-sort><button type="button" class="sort-open" id="sort-open" aria-haspopup="listbox" aria-expanded="false" aria-controls="sort-menu" aria-labelledby="sort-label sort-now">' + icon.sort + '<span id="sort-label">Sort</span><strong id="sort-now">Featured</strong>' + icon.chevron + '</button>' +
    '<ul class="sort-menu" id="sort-menu" role="listbox" tabindex="-1" aria-labelledby="sort-label">' + sortOptions(items).map(([v, label], i) => '<li role="option" id="sort-' + (v || 'featured') + '" data-value="' + v + '" aria-selected="' + !i + '">' + label + icon.check + '</li>').join('') + '</ul></div></div></div>' +
    '<div class="list">' +
    '<dialog id="filters" class="filters" aria-label="Filters"><div class="filters-head"><h2>Filter</h2><button type="button" class="link" data-clear data-clear-all hidden>Clear all</button>' + closeBtn('Close filters') + '</div><form data-filters>' + groups.map(filterGroup).join('') + '</form><div class="filters-foot"><button type="button" class="btn btn-line" data-clear data-clear-all hidden>Clear all</button><button type="button" class="btn" data-close data-show>Show ' + count(items.length) + '</button></div></dialog>' +
    '<div class="list-main"><div class="status"><p role="status" data-count>' + count(items.length) + '</p><div class="active strip" data-active></div></div><div class="grid' + (items.length < 3 ? ' pair' : '') + '" data-grid>' + items.map((p, i) => card(root, p, { eager: i < 2 })).join('') + '</div>' +
    '<div class="empty" data-empty hidden><h2>No jerseys match</h2><p data-empty-text></p><div class="ctas"><button type="button" class="btn" data-clear>Show all jerseys</button><a class="btn btn-line" data-empty-ask target="_blank" rel="noopener" href="' + esc(generalChat) + '">Ask us to find it</a></div></div></div></div>' +
    '<section class="ask request" data-request><h2 class="big">Can’t find your jersey?</h2><div><p>Tell us the team, season and size you want and we’ll check if we can get it for you.</p><a class="btn" data-request-ask data-sport="' + esc(sport) + '" target="_blank" rel="noopener" href="' + esc(waLink(store.whatsappNumber, requestMessage('', sport))) + '">Request on WhatsApp' + icon.arrow + '</a></div></section>';
  add(slug + '/', shell({ path: slug + '/', title, description, main, listing: true, active: slug + '/', jsonld: [crumbLD(trail), itemListLD(h1, items)] }));
}
listingPage({ slug: 'jerseys', h1: 'All jerseys', title: 'All Jerseys: Football, Cricket and F1 | ' + store.brandName, description: count(products.length) + ' from ' + teams.length + ' teams, ' + priceText(products) + '. Filter by team, colour or price and order on WhatsApp.', intro: livePrice(esc(teams.length + ' teams, ' + priceText(products) + ', in sizes ' + sizeRange + '.'), products), items: products, trail: [['Home', ''], ['All jerseys', 'jerseys/']], banner: store.hero[2] });
for (const c of categories) {
  const names = [...new Set(c.items.map(p => p.team))], seasons = [...new Set(c.items.map(p => p.season).filter(Boolean))];
  const copy = {
    Football: ['Football jerseys', 'Football Jerseys ' + seasons.join(', ') + ': Club Shirts | ' + store.brandName, 'Player Version ' + seasons.join(', ') + ' club jerseys, including ' + list(names.slice(0, 3)) + ', ' + priceText(c.items) + '. Order on WhatsApp.', seasons.join(', ') + ' shirts from ' + names.length + ' clubs, ' + priceText(c.items) + ' each.'],
    Cricket: ['India cricket jerseys', 'India Cricket Jerseys: Test, T20 and ODI | ' + store.brandName, 'India national team cricket jerseys: ' + list(c.items.map(p => p.name)) + ', ' + priceText(c.items) + '. Order on WhatsApp.', list(c.items.map(p => p.name)) + ', ' + priceText(c.items) + ' each.'],
    'Formula 1': ['Formula 1 jerseys', 'Mercedes AMG Petronas F1 Jerseys | ' + store.brandName, 'Mercedes AMG Petronas Formula 1 team jerseys in ' + list(c.items.map(p => (p.colour || '').toLowerCase())) + ', ' + priceText(c.items) + '. Order on WhatsApp.', list(names) + ' team jerseys in ' + list(c.items.map(p => (p.colour || '').toLowerCase())) + ', ' + priceText(c.items) + ' each.']
  }[c.name] || [c.label + ' jerseys', c.label + ' Jerseys | ' + store.brandName, c.label + ' jerseys ' + priceText(c.items) + '. Order on WhatsApp.', count(c.items.length) + ', ' + priceText(c.items) + '.'];
  listingPage({ slug: c.slug, h1: copy[0], title: copy[1], description: copy[2], intro: livePrice(esc(copy[3]), c.items, c.name), items: c.items, trail: [['Home', ''], [copy[0], c.slug + '/']], banner: c.banner, sport: c.name });
}

/* Product pages --------------------------------------------------------- */
for (const p of products) {
  const root = '../../', cat = categories.find(c => c.name === p.category);
  const trail = [['Home', ''], [cat.label, cat.slug + '/'], [p.name, p.path]];
  const siblings = products.filter(x => x.team === p.team && x.id !== p.id);
  const related = [...products.filter(x => x.category === p.category && x.team !== p.team), ...products.filter(x => x.category !== p.category)].slice(0, 4);
  const facts = [['Team', p.team], ['Season', p.season], ['Kit', p.kit], ['Version', p.version], ['Colour', p.colour], ['Sizes', store.sizes.join(', ')]].filter(([, v]) => v);
  const photos = p.photos.length ? p.photos : [undefined];
  const policy = (key, fallback) => esc(store.policies?.[key] || fallback);
  const main = '<div class="pdp"><div class="stage"><div class="pdp-top"><a class="back" data-back hidden href="' + root + cat.slug + '/">Back to results</a>' + crumbs(root, trail) + '</div><div class="gallery' + (photos.length > 1 ? ' many strip' : '') + '"' + (photos.length > 1 ? ' data-gallery tabindex="0" role="region" aria-label="Photos"' : '') + '>' + photos.map((photo, i) => photo ? '<button type="button" class="shot" data-zoom="' + root + photo.base + '-' + photo.widths.at(-1) + '.webp" aria-label="Zoom photo ' + (i + 1) + ' of ' + photos.length + '">' + img(root, p, { sizes: '(min-width:900px) 56vw, 100vw', eager: !i, photo, alt: p.name + ' jersey' + (i ? ', photo ' + (i + 1) : p.look ? '. ' + p.look : '') }) + '</button>' : '<div class="shot">' + img(root, p, {}) + '</div>').join('') + '</div>' +
    (photos.length > 1 ? '<div class="thumbs">' + photos.map((photo, i) => '<button type="button" data-thumb="' + i + '"' + (i ? '' : ' aria-current="true"') + ' aria-label="Show photo ' + (i + 1) + '">' + img(root, p, { sizes: '64px', photo, alt: '' }) + '</button>').join('') + '</div>' : '') + '</div>' +
    '<div class="buy"><p class="buy-team">' + esc([p.team === cat.label ? '' : p.team, p.kit && (cat.name === 'Cricket' ? p.kit : p.kit + ' kit'), p.season && 'Season ' + p.season].filter(Boolean).join(', ')) + '</p><h1>' + esc(p.name).replace(/(\S+ - \S+)$/, '<span class="nb">$1</span>') + '</h1><p class="buy-price">' + priceHTML(p) + '</p>' + (p.stockStatus && !p.soldOut ? '<p class="stock">' + (p.stockStatus === 'low_stock' ? 'Low stock' : 'In stock') + '</p>' : '') + '<div class="version-row">' + (p.version ? '<span class="version-tag">' + esc(p.version) + '</span>' : '') + '<button type="button" class="link" data-versions>Player vs Fan Version</button></div>' +
    orderForm(p, store, 'o') + '<script type="application/json" id="product">' + JSON.stringify({ product: { id: p.id, name: p.name, category: p.category, season: p.season || '', version: p.version || '', price: p.price, compareAtPrice: onSale(p) ? p.compareAtPrice : undefined, url: p.url, soldOut: p.soldOut || undefined, soldOutSizes: p.soldOutSizes, lowSizes: p.lowSizes, stockStatus: p.stockStatus }, store: { whatsappNumber: store.whatsappNumber, whatsappDisplay: store.whatsappDisplay, sizes: store.sizes, maxQuantity: store.maxQuantity } }).replace(/</g, '\\u003c') + '<\/script>' +
    '<dl class="terms"><div><dt>Payment</dt><dd>' + policy('payment', 'Nothing is charged on this website.') + '</dd></div><div><dt>Delivery</dt><dd>' + policy('delivery', 'Ask us for the time and charge to your PIN code.') + '</dd></div><div><dt>Returns</dt><dd>' + policy('returns', 'Check the terms with us before you confirm.') + '</dd></div></dl>' +
    (siblings.length ? '<div class="others"><p>More from ' + esc(p.team) + '</p><div>' + siblings.map(x => '<a href="' + root + x.path + '">' + img(root, x, { sizes: '72px', alt: '' }) + '<span>' + esc(x.name) + '<small data-price-of="' + x.id + '">' + money(x.price) + '</small></span></a>').join('') + '</div></div>' : '') + '</div></div>' +
    '<section class="facts" aria-label="Details"><div><h2>The jersey</h2>' + (p.look ? '<p>' + esc(p.look) + '</p>' : '') + (p.description ? '<p>' + esc(p.description) + '</p>' : '') + '<dl>' + facts.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + esc(v) + '</dd></div>').join('') + (p.material ? '<div><dt>Material</dt><dd>' + esc(p.material) + '</dd></div>' : '') + '</dl></div>' +
    '<div><h2>The fit</h2><p>' + (p.version === 'Player Version' ? 'Player Version jerseys generally have a slimmer, athletic fit. If you like a more relaxed fit, consider sizing up.' : 'Measure a shirt that fits you well and we’ll tell you which size to pick.') + '</p><p>Fit varies by manufacturer, season and model.</p><button type="button" class="link" data-size-guide>Find your size</button></div>' +
    '<div><h2>Your order</h2><p>WhatsApp opens with your jersey, version, size, quantity and price typed out.</p><p>Your order is confirmed only after you send the message and we reply.</p><a class="link question" target="_blank" rel="noopener" href="' + esc(waLink(store.whatsappNumber, questionMessage(p))) + '">Ask a question about this jersey</a></div></section>' +
    '<section class="reviews" data-reviews aria-labelledby="reviews-title"' + (auth ? '' : ' hidden') + '><div class="review-sum"><h2 class="big" id="reviews-title">Reviews</h2><div data-review-sum>' + (auth ? '<p class="review-none">Bought this one? Tell other buyers how it fits and feels.</p></div><button type="button" class="btn btn-line" data-write-open aria-expanded="false" aria-controls="write-review">Write a review</button>' : '</div>') + '</div><div>' + (auth ? writeReview(root) : '') + '<ul class="review-list" data-review-list></ul><p class="error" role="alert" data-review-error></p><button type="button" class="btn btn-line" data-review-more hidden>Show more reviews</button></div></section>' +
    (related.length ? '<section class="block related"><h2 class="big">' + (siblings.length ? 'More jerseys' : 'You might also like') + '</h2><div class="grid four">' + related.map(x => card(root, x, { heading: 'h3', sizes: '(min-width:900px) 25vw, 50vw' })).join('') + '</div></section>' : '') +
    '<section class="block recent" data-recent aria-labelledby="recent-title" hidden><h2 class="big" id="recent-title">Recently viewed</h2><div class="grid four"></div></section>' +
    (p.soldOut ? '' : '<div class="sticky" data-sticky inert><div><strong>' + money(p.price) + '</strong><span data-sticky-size>Select a size</span></div><button type="button" class="btn btn-gold" data-sticky-order>Order now</button></div>') +
    '<dialog id="zoom" class="zoom" aria-label="' + esc(p.name) + ' photo">' + closeBtn('Close photo') + '<div class="zoom-scroll" tabindex="0"><img alt="' + esc(p.name) + ' jersey, enlarged"></div></dialog>';
  const offer = { '@type': 'Offer', url: p.url, price: String(p.price), priceCurrency: store.currency, itemCondition: undefined, seller: { '@id': site + '#store', '@type': 'Organization', name: store.brandName } };
  if (p.stockStatus) offer.availability = 'https://schema.org/' + { in_stock: 'InStock', low_stock: 'LimitedAvailability', out_of_stock: 'OutOfStock' }[p.stockStatus]; // stock is otherwise unknown, so nothing is claimed
  const desc = p.name + ' jersey, ' + (p.version ? p.version + ', ' : '') + money(p.price) + '. ' + (p.look ? p.look.split('. ')[0].replace(/\.$/, '') + '. ' : '') + 'Sizes ' + sizeRange + '. Order on WhatsApp.';
  add(p.path, shell({ path: p.path, type: 'product', title: p.name + ' Jersey' + (p.version ? ', ' + p.version : '') + ' | ' + store.brandName, description: desc, main, image: p.photos[0] ? p.photos[0].base + '-share.jpg' : undefined, section: cat.slug + '/',
    jsonld: [{ '@type': 'Product', name: p.name + ' jersey', sku: 'R99-' + p.id, image: p.photos.map(x => site + x.base + '-' + x.widths.at(-1) + '.webp'), description: desc, category: p.category + ' jerseys', color: p.colour || undefined, size: store.sizes, url: p.url, offers: offer }, crumbLD(trail)] }));
}

/* Account --------------------------------------------------------------- */
{ // Rewards don't exist yet, and sign-in only once it's set up. This page explains them, says so plainly, and shows what the browser itself has saved.
  const rewards = [['₹75', 'A friend’s first order', 'Added after their jersey is delivered.'], ['₹50', 'A review with a photo', 'For a jersey you bought from us, once we’ve checked it.'], ['₹100', 'Your birthday', 'Once a year.'], ['Varies', 'Special campaigns', 'The amount is shown with each one.']];
  const main = '<div class="list-top"><div class="list-title">' + crumbs('../', [['Home', ''], ['Account and rewards', 'account/']]) + '<h1 class="big">Account and rewards</h1><p>' + (auth ? 'Your details and orders, and how rewards will work once they open.' : 'Accounts and rewards aren’t open yet. Here’s how they’ll work, and what this browser has saved for you.') + '</p></div></div>' + (auth ? memberArea() : '') +
    '<section class="wallet" aria-labelledby="wallet-title"><div class="wallet-now"><h2 id="wallet-title">Relicz99 wallet</h2><p class="wallet-sum">₹0</p><p><strong>Opening soon.</strong> Store credit in rupees, with no points or tiers. You can’t earn or spend it yet.</p></div>' +
    '<ul class="rewards">' + rewards.map(([sum, what, how]) => '<li><strong>' + sum + '</strong><div><h3>' + what + '</h3><p>' + how + '</p></div></li>').join('') + '</ul><p class="wallet-terms">Every reward will show its expiry date and the smallest order you can use it on.</p></section>' +
    '<section class="refer" aria-labelledby="refer-title"><h2 class="big" id="refer-title">Bring a friend</h2><div class="refer-cols"><p class="refer-sum"><strong>₹50</strong> off your friend’s first order</p><p class="refer-sum"><strong>₹75</strong> store credit for you, after delivery</p></div><div class="refer-how"><ol><li><h3>Share your link</h3><p>You’ll get a code and link of your own when ' + (auth ? 'rewards' : 'accounts') + ' open.</p></li><li><h3>They order</h3><p>The code goes into their WhatsApp order.</p></li><li><h3>It’s delivered</h3><p>Your ₹75 is added once their jersey arrives.</p></li></ol><p>For new customers’ first orders only. Your own code won’t work on your own order.</p><p class="came-from" data-came-from hidden>You came here with referral code <strong></strong>. We’ll include it in your WhatsApp order.</p></div></section>' +
    '<section class="mine" aria-labelledby="mine-title"><h2 class="big" id="mine-title" tabindex="-1">Saved on this device</h2><p class="drawer-error" role="status" data-local-error></p><div class="mine-cols"><div><h3>Your bag</h3><div data-my-bag></div></div><div><h3>Orders opened in WhatsApp</h3><div data-my-enquiries></div></div></div><h3>Saved jerseys</h3><div data-my-saved></div><p class="mine-end"><button type="button" class="link" data-forget-all hidden>Delete everything saved in this browser</button></p><noscript><p>Turn on JavaScript to see your bag and saved jerseys.</p></noscript></section>';
  add('account/', shell({ path: 'account/', script: 'account', active: 'account/', title: 'Account and Rewards | ' + store.brandName, description: auth ? 'Sign in to ' + store.brandName + ' for your delivery details and orders, and see how store credit and referrals will work.' : 'How ' + store.brandName + ' store credit and referrals will work, plus your bag, saved jerseys and orders opened in WhatsApp on this device.', main, jsonld: [crumbLD([['Home', ''], ['Account and rewards', 'account/']])] }));
}

/* Curated collections ---------------------------------------------------- */
{ // One page for every collection: js/collection.js fills it from ?slug=. Not indexed, because the page itself is empty until then.
  const main = '<div class="list-top collection-top"><div class="list-title">' + crumbs('../', [['Home', ''], ['Collections', 'collections/']]) + '<h1 class="big" data-collection-name>Collections</h1><p data-collection-text></p></div><div class="collection-banner" data-collection-banner hidden></div></div><div class="collection">' +
    '<div data-state="loading"' + (exeqra ? '' : ' hidden') + '><p class="sr" role="status">Loading the collection</p><div class="grid four waiting" aria-hidden="true">' + '<div class="card"><div class="card-photo"></div></div>'.repeat(4) + '</div></div>' +
    '<div data-state="ready" hidden><p class="collection-count" role="status" data-collection-count></p><div class="grid four" data-collection-grid></div></div>' +
    '<div class="empty" data-state="gone"' + (exeqra ? ' hidden' : '') + '><h2>This collection isn’t open</h2><p>It may have ended, or the link may be out of date. Every jersey we list is still in the shop.</p><div class="ctas"><a class="btn" href="../jerseys/">Shop all jerseys</a></div></div>' +
    '<div class="empty" data-state="failed" hidden><h2>This collection didn’t load</h2><p>Check your connection and try again, or see every jersey we list.</p><div class="ctas"><button type="button" class="btn" data-collection-retry>Try again</button><a class="btn btn-line" href="../jerseys/">Shop all jerseys</a></div></div></div>';
  add('collections/', shell({ path: 'collections/', script: 'collection', noindex: true, title: 'Collections | ' + store.brandName, description: 'Curated jersey collections from ' + store.brandName + '.', main }), false);
}

/* Help and 404 ---------------------------------------------------------- */
{
  const faq = [
    ['ordering', 'Ordering', [
      ['How do I order?', 'Open a jersey, pick your size and quantity, then press Order now. WhatsApp opens with your order typed out. Send the message and we reply there.'],
      ['Can I order more than one jersey?', 'Yes. Press Add to bag on each one, then open your bag and send everything in one WhatsApp message.'],
      ['Is my order confirmed when WhatsApp opens?', 'No. Your order is confirmed only after you send the message and we reply to confirm availability.'],
      ['How do I pay?', store.policies.payment || 'This website doesn’t take payments. Ask us about payment options on WhatsApp.'],
      ['How much do jerseys cost?', categories.map(c => c.label + ' jerseys are ' + priceText(c.items)).join('. ') + '.'],
      ['Can you get a jersey that isn’t listed?', 'Ask us. Send the team, player or design on WhatsApp and we’ll help you find it.']]],
    ['sizing', 'Sizes', [
      ['Which sizes do you list?', list(store.sizes) + '.'],
      ['How do Player Version jerseys fit?', 'They generally have a slimmer, athletic fit. If you like a more relaxed fit, consider sizing up. Fit varies by manufacturer, season and model.'],
      ['How do I choose?', 'Lay a shirt that fits you flat and measure it from armpit to armpit and from collar to hem. Send us those two numbers and we’ll tell you which size to pick.']]],
    ['delivery', 'Delivery and returns', [
      ['How long does delivery take, and what does it cost?', store.policies.delivery || 'Send us your PIN code on WhatsApp and ask for the time and charge before you confirm.'],
      ['Can I return or exchange a jersey?', store.policies.returns || 'Ask us for the return and exchange terms on WhatsApp before you confirm your order.']]]
  ];
  const main = '<div class="list-top"><div class="list-title">' + crumbs('../', [['Home', ''], ['Help', 'help/']]) + '<h1 class="big">Help</h1><p>Ordering, sizes, delivery and what Player Version means.</p></div></div><div class="help"><nav class="chips strip" aria-label="Help topics">' + [...faq.map(([id, h]) => [id, h]), ['versions-explained', 'Player vs Fan Version'], ['privacy', 'Privacy'], ['about', 'About']].map(([id, h]) => '<a class="chip" href="#' + id + '">' + h + '</a>').join('') + '</nav>' + faq.map(([id, h, qs]) => '<section id="' + id + '"><h2>' + h + '</h2><div>' + qs.map(([q, a]) => '<h3>' + esc(q) + '</h3><p>' + (exeqra && q === 'How much do jerseys cost?' ? categories.map(c => esc(c.label) + ' jerseys are ' + livePrice(priceText(c.items), c.items, c.name)).join('. ') + '.' : esc(a)) + '</p>').join('') + (id === 'sizing' ? '<button type="button" class="btn btn-line" data-size-guide>Open the size guide</button>' : '') + '</div></section>').join('') +
    '<section id="versions-explained"><h2>Player vs Fan Version</h2><div class="wide">' + comparison('h3') + '</div></section>' +
    '<section id="privacy"><h2>Privacy</h2><div><p>' + (auth ? 'You can shop without an account, and this website has no analytics or advertising trackers.' : 'This website has no accounts, analytics or advertising trackers.') + ' Your bag, saved jerseys, recently viewed jerseys, codes and the orders you open in WhatsApp are kept in your own browser. We can’t see them. You can delete them on the <a href="../account/">account page</a>.</p>' + (auth ? '<p>If you sign in, Google’s Firebase checks it’s you, using your Google account, email or phone number. Phone sign-in also uses Google reCAPTCHA to stop robots. Our store server then keeps your name, email, phone number, delivery address, orders and reviews. To have them deleted, message us on WhatsApp.</p>' : '') + (exeqra ? '<p>To show current prices, stock and reviews, pages ask our store server for them. A search or filter you use is part of that request.</p>' : '') + '<p>If you arrive from a friend’s or creator’s link, its code is kept for 30 days and added to the WhatsApp message you send. You can remove it in your bag.</p><p>If you add your name, PIN code, number or email to a message, they go only into the WhatsApp message you choose to send. ' + (auth ? 'That message isn’t saved to your account.' : 'The website doesn’t store them.') + ' WhatsApp and Instagram handle your messages under their own privacy policies.</p><p>The site is hosted on GitHub Pages, which logs visitors’ IP addresses for security.</p></div></section>' +
    '<section id="about"><h2>About</h2><div><p>' + esc(store.brandName) + ' specialises in Player Version jerseys: football clubs, India cricket and Formula 1. Every order is a conversation with the store on WhatsApp.</p><p><a href="' + esc(generalChat) + '" target="_blank" rel="noopener">WhatsApp ' + esc(store.whatsappDisplay) + '</a><br><a href="' + esc(store.instagramUrl) + '" target="_blank" rel="noopener">Instagram ' + esc(store.instagramHandle) + '</a></p></div></section></div>';
  add('help/', shell({ path: 'help/', title: 'Ordering, Sizes and Delivery Help | ' + store.brandName, description: 'How to order a jersey from ' + store.brandName + ' on WhatsApp, how to choose your size, and how to ask about delivery and returns.', main, jsonld: [{ '@type': 'FAQPage', mainEntity: faq.flatMap(([, , qs]) => qs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }))) }, crumbLD([['Home', ''], ['Help', 'help/']])] }));
  add('404.html', shell({ path: '404.html', root: new URL(site).pathname, noindex: true, title: 'Page not found | ' + store.brandName, description: 'This page doesn’t exist.', main: '<div class="lost"><h1 class="big">That page isn’t here</h1><p>The jersey may have moved. Search for your team or see everything we list.</p><div class="ctas"><a class="btn" href="' + new URL(site).pathname + 'jerseys/">Shop jerseys</a><a class="btn btn-line" role="button" data-open="search" href="' + new URL(site).pathname + 'jerseys/">Search</a></div></div>' }), false);
}

/* Search index, sitemap, robots ------------------------------------------ */
const write = (f, s) => { fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true }); fs.writeFileSync(path.join(OUT, f), s); };
write('assets/catalog.json', JSON.stringify({
  store: { whatsappNumber: store.whatsappNumber, whatsappDisplay: store.whatsappDisplay, sizes: store.sizes, maxQuantity: store.maxQuantity },
  products: products.map(p => ({ id: p.id, name: p.name, team: p.team, category: p.category, season: p.season || '', version: p.version || '', price: p.price, compareAtPrice: onSale(p) ? p.compareAtPrice : undefined, path: p.path, url: p.url, soldOut: p.soldOut || undefined, soldOutSizes: p.soldOutSizes, lowSizes: p.lowSizes, terms: terms(p), photo: p.photos[0] && { base: (p.photos[0].cut || p.photos[0]).base, widths: (p.photos[0].cut || p.photos[0]).widths, bleed: p.photos[0].cut?.bleed } }))
}));
// Only codes that are switched on are published. Anyone can read this file, so don't put a secret code in it.
write('assets/coupons.json', JSON.stringify(coupons.filter(c => c.enabled)));
write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' + pages.filter(p => p.indexed).map(({ file }) => { const p = products.find(x => x.path === file); return '  <url><loc>' + site + file + '</loc>' + (p ? p.photos.map(x => '<image:image><image:loc>' + site + x.base + '-' + x.widths.at(-1) + '.webp</image:loc></image:image>').join('') : '') + '</url>'; }).join('\n') + '\n</urlset>\n');
write('robots.txt', 'User-agent: *\nAllow: /\n\nSitemap: ' + site + 'sitemap.xml\n');

// Remove pages for products that no longer exist.
const jerseyDir = path.join(OUT, 'jerseys');
for (const d of fs.readdirSync(jerseyDir, { withFileTypes: true })) if (d.isDirectory() && !slugs.has(d.name)) fs.rmSync(path.join(jerseyDir, d.name), { recursive: true });
console.log('Built ' + pages.length + ' pages for ' + products.length + ' jerseys.');
