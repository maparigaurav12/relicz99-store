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
// Store settings the browser needs (WhatsApp number, sizes, the jerseys that have a page). The catalogue itself comes from EXEQRA.
const storeConfig = { whatsappNumber: store.whatsappNumber, whatsappDisplay: store.whatsappDisplay, sizes: store.sizes, maxQuantity: store.maxQuantity, siteUrl: site, version: store.version, teamAliases: store.teamAliases || {}, pages: readJSON('products.json').map(p => p.slug), sportPages: store.categories.map(c => c.slug) }; // sportPages: the sports that have their own static listing page; any other EXEQRA category is listed at jerseys/?sport=<slug>
/* Google Analytics 4: the standard Google tag, loaded async, on every page while data/store.json names a measurement id. */
const ga4 = String(store.analytics?.ga4MeasurementId || '').trim();
if (ga4 && !/^G-[A-Z0-9]{4,20}$/.test(ga4)) throw new Error('store.json: analytics.ga4MeasurementId must look like G-XXXXXXXXXX');
const ga4Tag = ga4 ? '<!-- Google tag (gtag.js) -->\n<script async src="https://www.googletagmanager.com/gtag/js?id=' + ga4 + '"><\/script>\n<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag(\'js\',new Date());gtag(\'config\',\'' + ga4 + '\');<\/script>\n' : '';
const version = f => f + '?v=' + crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex').slice(0, 8);

// The browser caches scripts by address, so each one carries its content hash. The import map does the same for scripts that load each other.
const SCRIPTS = ['shared', 'ui', 'coupons', 'attribution', 'wishlist', 'cart', 'analytics'], LIVE_SCRIPTS = ['exeqra', 'live'], AUTH_SCRIPTS = ['auth', 'member', 'review'];

/* EXEQRA live catalogue: off while baseUrl is empty. Pages then carry no setting, and the browser never loads the scripts or calls the server. */
const exeqra = store.exeqra?.baseUrl ? { ...store.exeqra, baseUrl: store.exeqra.baseUrl.replace(/\/+$/, '') } : null;
if (exeqra && !/^https:\/\/[^/\s]|^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(exeqra.baseUrl)) throw new Error('store.json: exeqra.baseUrl must start with https://');
if (exeqra && !['products', 'categories', 'collections', 'collectionItems'].every(k => exeqra.views?.[k])) throw new Error('store.json: exeqra.views is missing a view name'); // reviews and reviewMedia may be left empty until those views are published

/* Sign-in: the Firebase Web settings can be built in from data/store.json, or left blank there and read at runtime from
   GET /api/auth-config (the deployment's environment variables). Either way the pages carry the sign-in markup and scripts;
   the browser decides which to show once it knows whether sign-in is set up. */
const firebase = store.auth?.firebase || {};
const auth = firebase.apiKey ? { apiBaseUrl: (store.auth.apiBaseUrl || '').replace(/\/+$/, ''), firebase: { apiKey: firebase.apiKey, authDomain: firebase.authDomain, projectId: firebase.projectId, appId: firebase.appId } } : null;
if (auth && store.auth.provider !== 'firebase') throw new Error('store.json: auth.provider must be "firebase"');
if (auth?.apiBaseUrl && !/^https:\/\/[^/\s]|^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(auth.apiBaseUrl)) throw new Error('store.json: auth.apiBaseUrl must start with https://');
if (auth?.apiBaseUrl && /\/api$/.test(auth.apiBaseUrl)) throw new Error('store.json: leave /api off the end of auth.apiBaseUrl');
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
  user: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6"/></svg>',
  chevron: '<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9.5 6 6 6-6"/></svg>',
  check: '<svg class="check" viewBox="0 0 24 24" aria-hidden="true"><path d="m4.500 12.500 5 5 10-11"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19"/></svg>'
};
const closeBtn = label => '<button type="button" class="icon" data-close aria-label="' + label + '">' + icon.close + '</button>';
const generalChat = waLink(store.whatsappNumber, 'Hi! I have a question about your jerseys.');

const PRIMARY_NAV = [['football/', 'Football'], ['cricket/', 'Cricket'], ['matchday-specials/', 'Matchday Specials'], ['jerseys/', 'All Jerseys'], ['collections/', 'Collections']];
function shell({ path: pagePath, root = '../'.repeat(pagePath.split('/').length - 1), title, description, main, jsonld = [], image = 'assets/share.jpg', type = 'website', listing = false, script = '', noindex = false, active = '', section = '', preload = '' }) {
  const canonical = site + pagePath;
  // Primary navigation: Formula 1 keeps its page and products, but is no longer a primary link. Matchday Specials takes its place.
  const nav = cls => PRIMARY_NAV.map(([href, label]) => '<a href="' + root + href + '"' + (active === href ? ' aria-current="page"' : section === href ? ' aria-current="true"' : '') + (href === 'matchday-specials/' ? ' class="nav-matchday"' : cls ? ' class="' + cls + '"' : '') + '>' + label + '</a>').join('');
  return '<!DOCTYPE html>\n<html lang="en-IN" data-root="' + root + '">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n' + ga4Tag +
    '<title>' + esc(title) + '</title>\n<meta name="description" content="' + esc(description) + '">\n' +
    (noindex ? '<meta name="robots" content="' + (noindex === 'nofollow' ? 'noindex, nofollow' : 'noindex') + '">\n' : '<link rel="canonical" href="' + canonical + '">\n') +
    '<meta property="og:site_name" content="' + esc(store.brandName) + '">\n<meta property="og:type" content="' + type + '">\n<meta property="og:title" content="' + esc(title) + '">\n<meta property="og:description" content="' + esc(description) + '">\n<meta property="og:url" content="' + canonical + '">\n<meta property="og:image" content="' + site + image + '">\n<meta property="og:locale" content="en_IN">\n<meta name="twitter:card" content="summary_large_image">\n' +
    '<meta name="theme-color" content="#100f0d">\n<link rel="icon" href="' + root + 'assets/icon.svg" type="image/svg+xml">\n<link rel="apple-touch-icon" href="' + root + 'assets/icon-180.png">\n' +
    '<link rel="preload" href="' + root + 'assets/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>\n' + preload +
    '<link rel="stylesheet" href="' + root + version('css/style.css') + '">\n<script type="importmap">' + JSON.stringify({ imports: Object.fromEntries([...SCRIPTS, ...LIVE_SCRIPTS, ...AUTH_SCRIPTS].map(n => [(root || './') + 'js/' + n + '.js', (root || './') + version('js/' + n + '.js')])) }) + '<\/script>\n' + '<script type="application/json" id="store">' + JSON.stringify(storeConfig).replace(/</g, '\\u003c') + '<\/script>\n' + (exeqra ? '<script type="application/json" id="exeqra">' + JSON.stringify(exeqra).replace(/</g, '\\u003c') + '<\/script>\n<link rel="preconnect" href="' + esc(new URL(exeqra.baseUrl).origin) + '" crossorigin>\n' : '') + '<script type="application/json" id="auth">' + JSON.stringify(auth || { runtime: true }).replace(/</g, '\\u003c') + '<\/script>\n' + [...SCRIPTS, ...(exeqra ? LIVE_SCRIPTS : [])].map(n => '<link rel="modulepreload" href="' + root + version('js/' + n + '.js') + '">\n').join('') + '<script type="module" src="' + root + version('js/script.js') + '"><\/script>\n' +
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
    '<a class="icon top-account" href="' + root + 'account/" aria-label="Account"' + (active === 'account/' ? ' aria-current="page"' : '') + '>' + icon.user + '<span class="account-dot" aria-hidden="true"></span></a>' +
    '<button type="button" class="icon menu-open" data-open="menu" aria-label="Menu">' + icon.menu + '</button></div></header>\n' +
    '<main id="main">\n' + main + '\n</main>\n' +
    '<footer class="foot"><div class="foot-grid"><div class="foot-brand"><a class="brand" href="' + (root || './') + '">RELICZ<span>99</span></a><p>Player Version football, cricket and Formula 1 jerseys, ordered directly on WhatsApp.</p></div>' +
    '<nav aria-label="Shop"><h2>Shop</h2>' + nav() + '<div class="foot-collections" data-foot-collections hidden></div></nav>' +
    '<nav aria-label="Help"><h2>Help</h2><a href="' + root + 'help/#ordering">How to order</a><a href="' + root + 'help/#versions-explained">Player vs Fan Version</a><a href="' + root + 'help/#sizing">Sizes</a><a href="' + root + 'help/#delivery">Delivery and returns</a><a href="' + root + 'help/#privacy">Privacy</a><a href="' + root + 'help/#about">About</a><a href="' + root + 'account/"' + (active === 'account/' ? ' aria-current="page"' : '') + '>Account</a><a href="' + root + 'account/#orders">My Orders</a></nav>' +
    '<div><h2>Talk to us</h2><a href="' + esc(generalChat) + '" target="_blank" rel="noopener">WhatsApp ' + esc(store.whatsappDisplay) + '</a><a href="' + esc(store.instagramUrl) + '" target="_blank" rel="noopener">Instagram ' + esc(store.instagramHandle) + '</a></div></div>' +
    (pagePath ? '' : '<p class="foot-mark" aria-hidden="true">RELICZ<span>99</span></p>') + '<p class="foot-end">© ' + new Date().getFullYear() + ' ' + esc(store.brandName) + '</p></footer>\n' +
    '<dialog id="menu" class="sheet menu" aria-label="Menu"><div class="sheet-head"><span class="brand">RELICZ<span>99</span></span>' + closeBtn('Close menu') + '</div><div class="menu-body"><nav aria-label="Mobile">' + PRIMARY_NAV.map(([href, label, n]) => '<a href="' + root + href + '"' + (href === 'matchday-specials/' ? ' class="nav-matchday"' : '') + (active === href ? ' aria-current="page"' : section === href ? ' aria-current="true"' : '') + '>' + label + '<span data-menu-count></span></a>').join('') + '</nav>' +
    '<h2>Teams</h2><div class="chips strip" data-team-chips aria-busy="true"></div>' +
    '<ul class="menu-help"><li><button type="button" data-open="wishlist">Saved jerseys<span class="badge" data-badge="wishlist"></span></button></li><li><button type="button" data-open="cart">Bag<span class="badge" data-badge="cart"></span></button></li><li><a href="' + root + 'account/">Account</a></li><li><a href="' + root + 'account/#orders">My Orders</a></li><li><a href="' + root + 'help/#ordering">How to order</a></li><li><button type="button" data-versions>Player vs Fan Version</button></li><li><button type="button" data-size-guide>Size guide</button></li><li><a href="' + root + 'help/#delivery">Delivery and returns</a></li><li><a href="' + esc(store.instagramUrl) + '" target="_blank" rel="noopener">Instagram ' + esc(store.instagramHandle) + '</a></li></ul></div>' +
    '<div class="menu-foot"><a class="btn btn-full" href="' + esc(generalChat) + '" target="_blank" rel="noopener">' + icon.chat + 'Chat on WhatsApp</a></div></dialog>\n' +
    '<dialog id="search" class="sheet search" aria-label="Search jerseys"><form action="' + root + 'jerseys/" role="search"><label class="sr" for="q">Search by team, country or colour</label>' + icon.search + '<input id="q" name="q" type="search" placeholder="Team, country or colour" autocomplete="off" enterkeyhint="search">' + closeBtn('Close search') + '</form><div class="search-body"><p class="search-status" role="status" data-search-status></p><ul class="results" data-search-results></ul><div data-search-teams><h2>Teams</h2><div class="chips" data-team-chips></div></div></div><p class="search-ask">Can’t see your team or kit? <a class="link" data-search-ask target="_blank" rel="noopener" href="' + esc(waLink(store.whatsappNumber, requestMessage())) + '">' + requestLabel() + '</a></p></dialog>\n' +
    bagDrawer(root) + couponsDialog() + savedDrawer(root) + sizeGuide() + versionsDialog() + '<dialog id="quick" class="quick-view" aria-labelledby="quick-title"><div data-quick-body></div>' + closeBtn('Close quick order') + '</dialog>\n</body>\n</html>\n';
}

/* Admin console. Add a feature by putting one row in ADMIN_NAV, then writing its page with adminShell({ section }).
   href is from the site root, such as 'admin/' or 'admin/orders/'. */
const ADMIN_NAV = [
  ['campaigns', 'admin/', 'Campaigns']
];
function adminShell({ path: pagePath, root = '../'.repeat(pagePath.split('/').length - 1), title, description, main, script = 'admin', section = '' }) {
  const canonical = site + pagePath;
  const nav = ADMIN_NAV.map(([id, href, label]) => '<a href="' + root + href + '"' + (section === id ? ' aria-current="page"' : '') + '>' + esc(label) + '</a>').join('');
  return '<!DOCTYPE html>\n<html lang="en-IN" data-root="' + root + '">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n' + ga4Tag +
    '<title>' + esc(title) + '</title>\n<meta name="description" content="' + esc(description) + '">\n' +
    '<meta name="robots" content="noindex, nofollow">\n' +
    '<meta property="og:site_name" content="' + esc(store.brandName) + '">\n<meta property="og:type" content="website">\n<meta property="og:title" content="' + esc(title) + '">\n<meta property="og:description" content="' + esc(description) + '">\n<meta property="og:url" content="' + canonical + '">\n<meta property="og:image" content="' + site + 'assets/share.jpg">\n<meta property="og:locale" content="en_IN">\n<meta name="twitter:card" content="summary_large_image">\n' +
    '<meta name="theme-color" content="#100f0d">\n<link rel="icon" href="' + root + 'assets/icon.svg" type="image/svg+xml">\n<link rel="apple-touch-icon" href="' + root + 'assets/icon-180.png">\n' +
    '<link rel="preload" href="' + root + 'assets/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>\n' +
    '<link rel="stylesheet" href="' + root + version('css/style.css') + '">\n<script type="importmap">' + JSON.stringify({ imports: Object.fromEntries([...SCRIPTS, ...LIVE_SCRIPTS, ...AUTH_SCRIPTS].map(n => [(root || './') + 'js/' + n + '.js', (root || './') + version('js/' + n + '.js')])) }) + '<\/script>\n' + '<script type="application/json" id="store">' + JSON.stringify(storeConfig).replace(/</g, '\\u003c') + '<\/script>\n' + (exeqra ? '<script type="application/json" id="exeqra">' + JSON.stringify(exeqra).replace(/</g, '\\u003c') + '<\/script>\n<link rel="preconnect" href="' + esc(new URL(exeqra.baseUrl).origin) + '" crossorigin>\n' : '') + '<script type="application/json" id="auth">' + JSON.stringify(auth || { runtime: true }).replace(/</g, '\\u003c') + '<\/script>\n' +
    (script ? '<script type="module" src="' + root + version('js/' + script + '.js') + '"><\/script>\n' : '') +
    '</head>\n<body class="admin">\n<a class="skip" href="#main">Skip to content</a>\n' +
    '<div class="adm-app" data-admin>\n' +
    '<aside class="adm-side" id="adm-side" data-admin-side>\n' +
      '<div class="adm-side-brand"><a class="brand" href="' + root + 'admin/" aria-label="' + esc(store.brandName) + ' admin">RELICZ<span>99</span></a><p>Admin</p></div>\n' +
      '<nav class="adm-nav" aria-label="Admin">' + nav + '</nav>\n' +
      '<div class="adm-side-foot">' +
        '<p class="adm-as" data-admin-session hidden>Signed in as <strong data-admin-as></strong></p>' +
        '<button type="button" class="hub-signout" data-sign-out data-admin-session hidden>Sign out</button>' +
        '<a class="adm-shop" href="' + (root || './') + '">View shop</a>' +
      '</div>\n' +
    '</aside>\n' +
    '<div class="adm-frame">\n' +
      '<header class="adm-bar"><button type="button" class="icon" data-admin-nav aria-controls="adm-side" aria-expanded="false" aria-label="Open admin menu">' + icon.menu + '</button><a class="brand" href="' + root + 'admin/">RELICZ<span>99</span></a><span>Admin</span></header>\n' +
      '<main id="main">\n' + main + '\n</main>\n' +
    '</div>\n' +
    '<button type="button" class="adm-scrim" data-admin-nav-close hidden aria-label="Close admin menu"></button>\n' +
    '</div>\n</body>\n</html>\n';
}

/* Bag and saved jerseys: js/cart.js and js/wishlist.js fill these in */
const drawerHead = (id, title, count = '') => '<div class="drawer-head"><h2 id="' + id + '-title">' + title + count + '</h2>' + closeBtn('Close ' + title.toLowerCase()) + '</div>';
const bagDrawer = root => '<dialog id="cart" class="sheet drawer" aria-labelledby="cart-title">' + drawerHead('cart', 'Your bag', ' <span class="picked" data-bag-count></span>') +
  '<div class="drawer-body"><p class="sr" role="status" data-bag-status></p><p class="drawer-error" role="alert" data-bag-error></p><ul class="lines" data-bag-lines></ul>' +
  '<div class="drawer-empty" data-bag-empty><p class="drawer-title">Nothing here yet</p><p>Add jerseys from any page and send them in one WhatsApp message.</p><div class="ctas"><a class="btn" href="' + root + 'jerseys/">Shop jerseys</a><button type="button" class="btn btn-line" data-open="wishlist">Saved jerseys</button></div></div>' +
  '<div class="bag-extras" data-bag-extras hidden><div class="froms" data-from></div>' +
  '<details class="extra" data-promo-box><summary>Promo or creator code</summary><ul class="codes" data-codes></ul><div class="promo-gate" data-promo-gate><p data-promo-gate-text>Sign in to apply coupon codes.</p><a class="btn btn-line" data-promo-sign-in href="' + root + 'account/">Sign in</a></div><form class="promo" data-promo novalidate hidden><label class="sr" for="promo-code">Promo or creator code</label><input id="promo-code" name="code" placeholder="Enter code" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" aria-describedby="promo-error"><button class="btn">Apply</button><p class="error" id="promo-error" data-error="code" role="alert"></p></form><p class="promo-more" data-coupons-row hidden><button type="button" class="link" data-coupons-open aria-haspopup="dialog" aria-controls="coupons">View coupons</button></p></details>' +
  '<details class="extra"><summary>Save it for later or get a reminder</summary><form class="later" data-later novalidate><p>Your bag stays in this browser until you empty it. If you’d like a nudge, ask us on WhatsApp. We only message you if you send this.</p><label for="later-contact">Remind me on another number or email <span>(optional)</span></label><input id="later-contact" name="contact" maxlength="80" autocomplete="off" aria-describedby="later-error"><p class="error" id="later-error" data-error="contact" role="alert"></p><a class="btn btn-line btn-full" data-later-send target="_blank" rel="noopener" href="' + esc(generalChat) + '">Ask for a reminder on WhatsApp</a></form></details></div></div>' +
  '<div class="drawer-foot" data-bag-foot hidden><dl class="sums"><div><dt>Subtotal</dt><dd data-sum="subtotal"></dd></div><div class="savings" data-sum-row="savings"><dt>You save</dt><dd data-sum="savings"></dd></div><div class="sum-total"><dt>Estimated total</dt><dd data-sum="total"></dd></div></dl>' +
  '<a class="btn btn-gold btn-full" data-bag-order target="_blank" rel="noopener" href="' + esc(generalChat) + '">Order bag on WhatsApp</a><p class="fine" data-bag-fine>Nothing is charged here. We confirm availability, delivery and any code on WhatsApp.</p>' +
  '<div class="bag-sent" data-bag-sent role="status" hidden><p><strong>Send the message in WhatsApp to place your enquiry.</strong> Your order is confirmed only when we reply.</p><button type="button" class="link" data-bag-clear>Sent it? Empty the bag</button></div></div></dialog>\n';
// Public coupons, listed live from EXEQRA for a signed-in shopper who taps "View coupons" in the bag.
const couponsDialog = () => '<dialog id="coupons" class="coupons" aria-labelledby="coupons-title"><div class="coupons-head"><div><p class="coupons-kicker">Relicz99 offers</p><h2 id="coupons-title">Available coupons</h2></div>' + closeBtn('Close coupons') + '</div>' +
  '<div class="coupons-body"><p class="coupons-status" role="status" data-coupons-status></p><ul class="coupon-list" data-coupon-list></ul><div class="coupons-state" data-coupons-state hidden></div></div></dialog>\n';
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
  '<div class="member-wait" data-member-state="loading"><div class="hub-skeleton" aria-hidden="true"><span class="sk sk-avatar"></span><span class="sk sk-line sk-w40"></span><span class="sk sk-line sk-w60"></span><span class="sk sk-block"></span></div><p class="hub-loading-words" role="status" data-load-words>Checking whether you’re signed in…</p><p class="error" role="alert" data-say="load"></p><button type="button" class="btn btn-line" data-load-again hidden>Try again</button><noscript><p>Turn on JavaScript to sign in.</p></noscript></div>' +
  '<div class="signin hub-signin" data-member-state="out" hidden><div class="signin-why"><p class="hub-kicker">Relicz99 members</p><h2 class="big" tabindex="-1">Sign in to your account</h2><p>One account for your orders, store credit and delivery details. New here? Signing in creates your account.</p>' +
    '<ul class="hub-benefits">' + [['Order history', 'Every order you’ve placed with us, with its status, sizes and total.'], ['Store credit wallet', 'See your rupee balance, pending credit and every reward you’ve earned.'], ['Saved delivery PIN and birthday', 'Keep your details ready for your next WhatsApp order.'], ['Member-only coupons', 'Offers for members, ready to use when you order.']].map(([h, p]) => '<li><strong>' + h + '</strong><span>' + p + '</span></li>').join('') + '</ul>' +
    '<p class="signin-next" data-next-note hidden>We’ll take you back to the jersey so you can write your review.</p><p role="status" data-say="out"></p></div>' +
    '<div class="signin-ways hub-card"><h3 class="hub-card-title">Welcome</h3><button type="button" class="btn btn-line btn-full" data-google>' + googleMark + '<span data-label>Continue with Google</span></button><p class="error" role="alert" data-say="google"></p>' +
    '<div class="pick-tabs" role="group" aria-label="Or sign in with"><button type="button" data-way="email" aria-pressed="true">Email link</button><button type="button" data-way="phone" aria-pressed="false">Phone</button></div>' +
    '<div data-way-panel="email"><form data-email-form novalidate><p data-email-help>We’ll email you a link that signs you in. No password needed.</p>' + field('in-email', 'email', 'Email', 'type="email" autocomplete="email" inputmode="email" maxlength="254"') + '<button class="btn btn-gold btn-full">Email me a link</button></form>' +
      '<div class="signin-sent" data-link-sent tabindex="-1" hidden><p><strong>Check your email.</strong> We sent a sign-in link to <span data-sent-to></span>. Open it on this device. If you don’t see it, look in spam.</p><button type="button" class="link" data-link-again>Use another email or send again</button></div></div>' +
    '<div data-way-panel="phone" hidden><form data-phone-form novalidate><p>We’ll text you a 6-digit code. Your operator’s SMS charges may apply.</p>' + field('in-phone', 'phone', 'Mobile number', 'type="tel" autocomplete="tel" maxlength="20"', { before: plus91 }) + '<button class="btn btn-gold btn-full">Text me a code</button></form>' +
      '<form data-code-form novalidate hidden><p>Enter the code we sent to <strong data-code-to></strong>.</p>' + field('in-code', 'code', '6-digit code', 'type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7"') + '<p class="error" role="alert" data-say="code"></p><button class="btn btn-gold btn-full">Sign in</button><div class="signin-more"><button type="button" class="link" data-code-again>Send again</button><button type="button" class="link" data-code-back>Use another number</button></div></form><div data-robot-check></div></div>' +
    '<p class="fine">Sign-in is run by Google’s Firebase. <a href="../help/#privacy">How we use your details</a></p></div></div>' +
  '<div class="account hub" data-member-state="in" hidden>' +
    '<div class="account-top hub-head"><span class="hub-avatar" data-initials aria-hidden="true">R9</span><div class="hub-who"><p class="hub-kicker">Member</p><h2 class="big" tabindex="-1" data-hello>Your account</h2><p class="hub-as">Signed in as <strong data-signed-in-as></strong></p>' +
      '<p class="hub-pills"><span class="hub-pill" data-pill-credit hidden></span><span class="hub-pill" data-pill-orders hidden></span></p></div>' +
      '<button type="button" class="hub-signout" data-sign-out>Sign out</button></div>' +
    '<nav class="hub-tabs" aria-label="Account sections"><a href="#orders" data-tab="orders">Orders</a><a href="#wallet" data-tab="wallet">Wallet</a><a href="#profile" data-tab="profile">Profile</a><a href="#saved" data-tab="saved">Saved</a></nav>' +
    '<div class="hub-panel" data-panel="orders" id="orders"><div class="hub-panel-head"><h3>My orders</h3><p>Orders linked to your account, newest first.</p></div><div data-my-orders></div></div>' +
    '<div class="hub-panel" data-panel="profile" id="profile"><div class="hub-panel-head"><h3>My profile</h3><p>Used to fill in your WhatsApp orders faster.</p></div><form data-profile novalidate><div class="profile-grid">' + field('me-name', 'full_name', 'Full name', 'type="text" autocomplete="name" maxlength="100"') + field('me-phone', 'phone', 'Mobile number', 'type="tel" autocomplete="tel" maxlength="20"', { before: plus91 }) + field('me-pincode', 'default_pincode', 'Delivery PIN code', 'type="text" inputmode="numeric" autocomplete="postal-code" maxlength="6" pattern="[1-9][0-9]{5}"') + field('me-birthday', 'birthday', 'Birthday', 'type="date" autocomplete="bday"', { note: 'optional' }) +
      '</div><p class="error" role="alert" data-say="profile"></p><div class="save-row"><button class="btn btn-gold">Save details</button><p role="status" data-say="saved"></p></div></form></div>' +
  '</div></section>';
  '<div class="member-wait" data-member-state="loading"><div class="hub-skeleton" aria-hidden="true"><span class="sk sk-avatar"></span><span class="sk sk-line sk-w40"></span><span class="sk sk-line sk-w60"></span><span class="sk sk-block"></span></div><p class="hub-loading-words" role="status" data-load-words>Checking whether you’re signed in…</p><p class="error" role="alert" data-say="load"></p><button type="button" class="btn btn-line" data-load-again hidden>Try again</button><noscript><p>Turn on JavaScript to sign in.</p></noscript></div>' +
  '<div class="signin" data-member-state="out" hidden><div class="signin-why"><h2 class="big" tabindex="-1">Sign in</h2><p>Save your delivery details and see your orders. If you’re new, signing in makes your account.</p><p class="signin-next" data-next-note hidden>We’ll take you back to the jersey so you can write your review.</p><p role="status" data-say="out"></p></div>' +
    '<div class="signin-ways"><button type="button" class="btn btn-line btn-full" data-google>' + googleMark + '<span data-label>Continue with Google</span></button><p class="error" role="alert" data-say="google"></p>' +
    '<div class="pick-tabs" role="group" aria-label="Or sign in with"><button type="button" data-way="email" aria-pressed="true">Email link</button><button type="button" data-way="phone" aria-pressed="false">Phone</button></div>' +
    '<div data-way-panel="email"><form data-email-form novalidate><p data-email-help>We’ll email you a link that signs you in. No password needed.</p>' + field('in-email', 'email', 'Email', 'type="email" autocomplete="email" inputmode="email" maxlength="254"') + '<button class="btn btn-gold btn-full">Email me a link</button></form>' +
      '<div class="signin-sent" data-link-sent tabindex="-1" hidden><p><strong>Check your email.</strong> We sent a sign-in link to <span data-sent-to></span>. Open it on this device. If you don’t see it, look in spam.</p><button type="button" class="link" data-link-again>Use another email or send again</button></div></div>' +
    '<div data-way-panel="phone" hidden><form data-phone-form novalidate><p>We’ll text you a 6-digit code. Your operator’s SMS charges may apply.</p>' + field('in-phone', 'phone', 'Mobile number', 'type="tel" autocomplete="tel" maxlength="20"', { before: plus91 }) + '<button class="btn btn-gold btn-full">Text me a code</button></form>' +
      '<form data-code-form novalidate hidden><p>Enter the code we sent to <strong data-code-to></strong>.</p>' + field('in-code', 'code', '6-digit code', 'type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7"') + '<p class="error" role="alert" data-say="code"></p><button class="btn btn-gold btn-full">Sign in</button><div class="signin-more"><button type="button" class="link" data-code-again>Send again</button><button type="button" class="link" data-code-back>Use another number</button></div></form><div data-robot-check></div></div>' +
    '<p class="fine">Sign-in is run by Google’s Firebase. <a href="../help/#privacy">How we use your details</a></p></div></div>' +
  '<div class="account" data-member-state="in" hidden><div class="account-top"><div><h2 class="big" tabindex="-1" data-hello>Your account</h2><p>Signed in as <strong data-signed-in-as></strong></p></div><button type="button" class="btn btn-line" data-sign-out>Sign out</button></div>' +
    '<div class="account-cols"><div><h3>My profile</h3><form data-profile novalidate>' + field('me-name', 'full_name', 'Full name', 'type="text" autocomplete="name" maxlength="100"') + field('me-phone', 'phone', 'Mobile number', 'type="tel" autocomplete="tel" maxlength="20"', { before: plus91 }) + field('me-pincode', 'default_pincode', 'Delivery PIN code', 'type="text" inputmode="numeric" autocomplete="postal-code" maxlength="6" pattern="[1-9][0-9]{5}"') + field('me-birthday', 'birthday', 'Birthday', 'type="date" autocomplete="bday"', { note: 'optional' }) +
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
  const built = byId(store.versionPhoto);
  const priceLines = [...new Set(products.map(p => p.price))].sort((a, b) => a - b).map(price => list(categories.filter(c => c.items.some(p => p.price === price)).map((c, i) => i && c.label === 'Cricket' ? 'cricket' : c.label)) + ' jerseys are ' + money(price));
  const sample = byId(store.versionPhoto) || products[0]; // the order-slip illustration, a piece of page design rather than a listing
  // Listing surfaces on the homepage (hero line-up, sport tiles, collection rails, cricket showcase, teams) are empty skeletons here;
  // js/live.js fills them from EXEQRA categories, collections and products, so no product card or count is baked into the page.
  const skelCards = (n, cls = '') => ('<div class="skel-card' + cls + '" aria-hidden="true"><div class="skel-photo"></div><div class="skel-text"><div class="skel-line tiny"></div><div class="skel-line"></div><div class="skel-line short"></div><div class="skel-line price"></div></div></div>').repeat(n);
  const main =
  '<section class="hero" id="home"><h1>Wear <br>your game</h1><div class="lineup" data-hero aria-busy="true" aria-label="Loading featured jerseys">' + [0, 1, 2, 3, 4].map(i => '<span class="skel-hero n' + i + '" aria-hidden="true"></span>').join('') + '</div>' +
  '<div class="hero-row"><p>Player Version jerseys for football, cricket and Formula 1, ' + livePrice(priceText(products), products) + '. Pick your size and order on WhatsApp.</p><div class="ctas"><a class="btn btn-gold" href="jerseys/">Shop jerseys' + icon.arrow + '</a><a class="btn btn-ghost" href="collections/">Explore collections</a></div></div></section>\n' +

  '<section class="block" id="collections" tabindex="-1"><h2 class="big">Shop by sport</h2><div class="sports" data-sports aria-busy="true" aria-label="Loading sports">' + [0, 1, 2].map(() => '<div class="sport skel-sport" aria-hidden="true"><div class="sport-text"><span class="skel-line sport-name"></span><span class="skel-line sport-meta"></span></div><div class="sport-photo"><span class="skel-shape"></span></div></div>').join('') + '</div></section>\n' +

  '<section class="block season" id="collection" data-home-collection="26-27-club-jerseys" aria-busy="true"><div class="head"><h2 class="big" data-collection-heading><span class="skel-line skel-heading" aria-hidden="true"></span></h2><a class="more" data-collection-more href="collections/?slug=26-27-club-jerseys" hidden>See all' + icon.arrow + '</a></div><div class="grid lead" data-collection-grid>' + skelCards(5) + '</div></section>\n' +

  (exeqra ? '<section class="picks" data-picks aria-label="Picked for you to browse" hidden><div class="head"><div class="pick-tabs" data-pick-tabs role="group" aria-label="Choose a list"></div><div class="rail-nav"><button type="button" class="icon" data-rail="-1" aria-label="Previous jerseys" disabled>' + icon.arrow + '</button><button type="button" class="icon" data-rail="1" aria-label="Next jerseys">' + icon.arrow + '</button></div></div><div class="rail strip" tabindex="0" role="region" aria-label="Jerseys, scrolls sideways"></div></section>\n' : '') +

  '<section class="built" aria-labelledby="built-title"><h2 id="built-title">Player Version. <br><span>Built different.</span></h2>' +
  (built ? '<a class="built-photo" href="' + built.path + '">' + img('', built, { sizes: '(min-width:900px) 42vw, 100vw' }) + '</a>' : '') +
  '<div class="built-text"><p>' + esc(store.brandName) + ' specialises in Player Version jerseys. They generally have a slimmer, athletic cut than Fan Versions, with lightweight construction and match-inspired details.</p><a class="btn btn-gold caps" href="#player-vs-fan" data-scroll>Understand the difference' + icon.arrow + '</a></div></section>\n' +

  '<section class="block compare" id="player-vs-fan" tabindex="-1" aria-labelledby="pvf-title"><div class="compare-text"><h2 class="big" id="pvf-title">Player vs Fan Version</h2>' + versusNote + '<button type="button" class="btn btn-line" data-size-guide>Find your size</button></div>' + comparison('h3', false) + '</section>\n' +

  '<section class="india" data-india aria-labelledby="india-title" aria-busy="true"><div class="india-text"><h2 class="big" id="india-title">One India, every format</h2><ul data-india-list><li class="skel-line" aria-hidden="true"></li><li class="skel-line" aria-hidden="true"></li><li class="skel-line" aria-hidden="true"></li></ul></div><div class="india-photos" data-india-photos><span class="skel-hero skel-india back" aria-hidden="true"></span><span class="skel-hero skel-india front" aria-hidden="true"></span><span class="skel-hero skel-india front" aria-hidden="true"></span></div></section>\n' +

  '<section class="away" data-home-collection="away-days" aria-labelledby="away-title" aria-busy="true"><div class="away-text"><h2 class="big" id="away-title" data-collection-heading><span class="skel-line skel-heading" aria-hidden="true"></span></h2><a class="more" data-collection-more href="collections/?slug=away-days" hidden>See all' + icon.arrow + '</a><div class="rail-nav"><button type="button" class="icon" data-rail="-1" aria-label="Previous jerseys" disabled>' + icon.arrow + '</button><button type="button" class="icon" data-rail="1" aria-label="Next jerseys">' + icon.arrow + '</button></div></div><div class="rail strip" data-collection-rail tabindex="0" role="region" aria-label="Jerseys, scrolls sideways">' + skelCards(4, ' rail-skel') + '</div></section>\n' +

  '<section class="teams" id="teams" aria-labelledby="teams-title" aria-busy="true"><div class="teams-list"><h2 id="teams-title">Find your team</h2><ul data-teams><li class="skel-line" aria-hidden="true"></li><li class="skel-line" aria-hidden="true"></li><li class="skel-line" aria-hidden="true"></li></ul></div><div class="teams-photo" data-team-photos aria-hidden="true"><span class="skel-hero skel-team"></span></div></section>\n' +

  '<section class="block how" id="how"><div class="how-text"><h2 class="big">Order in one message</h2><ol><li><h3>Pick a jersey and size</h3><p>Every jersey is listed in sizes ' + sizeRange + '.</p></li><li><h3>Send it on WhatsApp</h3><p>Your order is already typed out. Just press send.</p></li><li><h3>Talk to the store</h3><p>We reply on ' + esc(store.whatsappDisplay) + ' to confirm availability and the details of your order.</p></li></ol><p class="how-price">' + (exeqra ? categories.map(c => esc(c.label) + ' jerseys are ' + livePrice(priceText(c.items), c.items, c.name)) : priceLines.map(esc)).join('. ') + '.</p></div>' +
  '<figure class="slip"><div class="slip-photo">' + img('', sample, { sizes: '(min-width:1000px) 26vw, 45vw', alt: '' }) + '</div><div class="slip-text"><figcaption>Your message, typed for you</figcaption><p class="slip-name">' + esc(sample.name) + '</p><dl>' +
    [['Size', store.sizes[2] || store.sizes[0]], ['Quantity', 1], ['Price', money(sample.price)], ['Season', sample.season], ['Version', sample.version]].filter(([, v]) => v).map(([k, v]) => '<div><dt>' + k + '</dt><dd' + (exeqra && k === 'Price' ? ' data-price-of="' + sample.id + '"' : '') + '>' + esc(v) + '</dd></div>').join('') + '</dl><p class="slip-note">The jersey’s link is included, so we know exactly which one you want.</p></div></figure></section>\n' +

  '<section class="ask"><div><h2 class="big">Can’t find your jersey?</h2><p>Tell us the team, player or design you want and we’ll help you find it.</p><a class="btn" href="' + esc(waLink(store.whatsappNumber, requestMessage())) + '" target="_blank" rel="noopener">Ask on WhatsApp' + icon.arrow + '</a></div><a class="ask-social" href="' + esc(store.instagramUrl) + '" target="_blank" rel="noopener"><span>Follow us on Instagram</span><strong>' + esc(store.instagramHandle) + '</strong></a></section>';
  add('', shell({ path: '', root: '', title: 'Football, Cricket and F1 Jerseys Online | ' + store.brandName, description: 'Shop Player Version club, India cricket and Mercedes F1 jerseys ' + priceText(products) + '. Sizes ' + sizeRange + '. Choose your jersey and order on WhatsApp.', main,
    jsonld: [{ '@type': 'Organization', '@id': site + '#store', name: store.brandName, url: site, logo: site + 'assets/icon-180.png', sameAs: [store.instagramUrl], contactPoint: { '@type': 'ContactPoint', contactType: 'sales', telephone: '+' + store.whatsappNumber } }, { '@type': 'WebSite', name: store.brandName, url: site, potentialAction: { '@type': 'SearchAction', target: site + 'jerseys/?q={search_term_string}', 'query-input': 'required name=search_term_string' } }] }));
}

/* Listing pages --------------------------------------------------------- */
// Listing pages carry no jerseys, counts or filter options in their HTML: js/listing.js draws the sport tabs, intro,
// filter facets, sort options and cards from EXEQRA. Only the page's own heading and search-engine copy are built in.
const skelCards = n => '<div class="skel-card" aria-hidden="true"><div class="skel-photo"></div><div class="skel-text"><div class="skel-line tiny"></div><div class="skel-line"></div><div class="skel-line short"></div><div class="skel-line price"></div></div></div>'.repeat(n);
const skelTiles = n => '<div class="collection-tile skel-tile" aria-hidden="true"><div class="collection-tile-photo skel-photo"></div><div class="collection-tile-text"><div class="skel-line title"></div><div class="skel-line"></div><div class="skel-line short"></div></div></div>'.repeat(n);
const skelFacets = '<div class="skel-facets" aria-hidden="true">' + [5, 3, 4, 2].map(n => '<div class="skel-facet"><div class="skel-line head"></div>' + '<div class="skel-line opt"></div>'.repeat(n) + '</div>').join('') + '</div>';
const sortChoices = [['', 'Featured'], ['new', 'Newest added'], ['low', 'Price, low to high'], ['high', 'Price, high to low'], ['az', 'Name, A to Z']];
function listingPage({ slug, h1, title, description, trail, sport = '', sportSlug = '' }) {
  const root = '../';
  const main = '<div class="list-top"><div class="list-title">' + crumbs(root, trail) + '<h1 class="big" data-list-title>' + esc(h1) + '</h1><p data-intro aria-busy="true"><span class="skel-line" aria-hidden="true"></span></p></div><div class="list-photo" data-list-photo aria-hidden="true" hidden></div></div>' +
    '<div class="bar"><nav class="tabs strip" aria-label="Sport" data-sport-tabs data-sport="' + esc(sportSlug) + '" aria-busy="true"><span class="skel-tab" aria-hidden="true"></span><span class="skel-tab" aria-hidden="true"></span><span class="skel-tab" aria-hidden="true"></span><span class="skel-tab" aria-hidden="true"></span></nav>' +
    '<div class="tools"><button type="button" class="filter-open" data-open="filters">' + icon.filter + 'Filter<span class="picked" data-filter-count></span></button>' +
    '<div class="sort" data-sort><button type="button" class="sort-open" id="sort-open" aria-haspopup="listbox" aria-expanded="false" aria-controls="sort-menu" aria-labelledby="sort-label sort-now">' + icon.sort + '<span id="sort-label">Sort</span><strong id="sort-now">Featured</strong>' + icon.chevron + '</button>' +
    '<ul class="sort-menu" id="sort-menu" role="listbox" tabindex="-1" aria-labelledby="sort-label">' + sortChoices.map(([v, label], i) => '<li role="option" id="sort-' + (v || 'featured') + '" data-value="' + v + '" aria-selected="' + !i + '"' + (v === 'low' || v === 'high' ? ' hidden' : '') + '>' + label + icon.check + '</li>').join('') + '</ul></div></div></div>' +
    '<div class="list">' +
    '<dialog id="filters" class="filters" aria-label="Filters"><div class="filters-head"><h2>Filter</h2><button type="button" class="link" data-clear data-clear-all hidden>Clear all</button>' + closeBtn('Close filters') + '</div><form data-filters aria-busy="true" aria-label="Loading filters">' + skelFacets + '</form><div class="filters-foot"><button type="button" class="btn btn-line" data-clear data-clear-all hidden>Clear all</button><button type="button" class="btn" data-close data-show>Show jerseys</button></div></dialog>' +
    '<div class="list-main"><div class="status"><p role="status" data-count><span class="sr">Loading jerseys</span><span class="skel-line skel-count" aria-hidden="true"></span></p><div class="active strip" data-active></div></div><div class="grid" data-grid aria-busy="true">' + skelCards(6) + '</div>' +
    '<div class="empty" data-empty hidden><h2>No jerseys match</h2><p data-empty-text></p><div class="ctas"><button type="button" class="btn" data-clear>Show all jerseys</button><a class="btn btn-line" data-empty-ask target="_blank" rel="noopener" href="' + esc(generalChat) + '">Ask us to find it</a></div></div></div></div>' +
    '<section class="ask request" data-request><h2 class="big">Can’t find your jersey?</h2><div><p>Tell us the team, season and size you want and we’ll check if we can get it for you.</p><a class="btn" data-request-ask data-sport="' + esc(sport) + '" target="_blank" rel="noopener" href="' + esc(waLink(store.whatsappNumber, requestMessage('', sport))) + '">Request on WhatsApp' + icon.arrow + '</a></div></section>';
  add(slug + '/', shell({ path: slug + '/', title, description, main, listing: true, active: slug + '/', jsonld: [crumbLD(trail)] }));
}
listingPage({ slug: 'jerseys', h1: 'All jerseys', title: 'All Jerseys: Football, Cricket and F1 | ' + store.brandName, description: 'Player Version football, cricket and Formula 1 jerseys. Filter by team, colour or price and order on WhatsApp.', trail: [['Home', ''], ['All jerseys', 'jerseys/']] });
for (const c of categories) {
  const copy = {
    Football: ['Football jerseys', 'Football Jerseys: Club Shirts | ' + store.brandName, 'Player Version club football jerseys. Pick your size and order on WhatsApp.'],
    Cricket: ['India cricket jerseys', 'India Cricket Jerseys | ' + store.brandName, 'India national team cricket jerseys, Player Version. Pick your size and order on WhatsApp.'],
    'Formula 1': ['Formula 1 jerseys', 'Formula 1 Jerseys | ' + store.brandName, 'Formula 1 team jerseys, Player Version. Pick your size and order on WhatsApp.']
  }[c.name] || [c.label + ' jerseys', c.label + ' Jerseys | ' + store.brandName, c.label + ' jerseys, Player Version. Pick your size and order on WhatsApp.'];
  listingPage({ slug: c.slug, h1: copy[0], title: copy[1], description: copy[2], trail: [['Home', ''], [copy[0], c.slug + '/']], sport: c.name, sportSlug: c.slug });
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
    '<div class="buy"><p class="buy-team">' + esc([p.team === cat.label ? '' : p.team, p.kit && (cat.name === 'Cricket' ? p.kit : p.kit + ' kit'), p.season && 'Season ' + p.season].filter(Boolean).join(', ')) + '</p><h1>' + esc(p.name).replace(/(\S+ - \S+)$/, '<span class="nb">$1</span>') + '</h1><p class="buy-price"' + (exeqra ? ' aria-busy="true"><span class="skel-line skel-buy-price" aria-hidden="true"></span><span class="sr">Loading price</span>' : '>' + priceHTML(p)) + '</p>' + (p.stockStatus && !p.soldOut ? '<p class="stock">' + (p.stockStatus === 'low_stock' ? 'Low stock' : 'In stock') + '</p>' : '') + '<div class="version-row">' + (p.version ? '<span class="version-tag">' + esc(p.version) + '</span>' : '') + '<button type="button" class="link" data-versions>Player vs Fan Version</button></div>' +
    orderForm(p, store, 'o') + '<script type="application/json" id="product">' + JSON.stringify({ product: { id: p.id, name: p.name, category: p.category, season: p.season || '', version: p.version || '', price: p.price, awaitingLive: exeqra ? true : undefined, compareAtPrice: onSale(p) ? p.compareAtPrice : undefined, url: p.url, soldOut: p.soldOut || undefined, soldOutSizes: p.soldOutSizes, lowSizes: p.lowSizes, stockStatus: p.stockStatus }, store: { whatsappNumber: store.whatsappNumber, whatsappDisplay: store.whatsappDisplay, sizes: store.sizes, maxQuantity: store.maxQuantity } }).replace(/</g, '\\u003c') + '<\/script>' +
    '<dl class="terms"><div><dt>Payment</dt><dd>' + policy('payment', 'Nothing is charged on this website.') + '</dd></div><div><dt>Delivery</dt><dd>' + policy('delivery', 'Ask us for the time and charge to your PIN code.') + '</dd></div><div><dt>Returns</dt><dd>' + policy('returns', 'Check the terms with us before you confirm.') + '</dd></div></dl>' +
    (exeqra ? '<div class="others" data-others hidden><p data-others-title></p><div></div></div>' : siblings.length ? '<div class="others"><p>More from ' + esc(p.team) + '</p><div>' + siblings.map(x => '<a href="' + root + x.path + '">' + img(root, x, { sizes: '72px', alt: '' }) + '<span>' + esc(x.name) + '<small data-price-of="' + x.id + '">' + money(x.price) + '</small></span></a>').join('') + '</div></div>' : '') + '</div></div>' +
    '<section class="facts" aria-label="Details"><div><h2>The jersey</h2>' + (p.look ? '<p>' + esc(p.look) + '</p>' : '') + (p.description ? '<p>' + esc(p.description) + '</p>' : '') + '<dl>' + facts.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + esc(v) + '</dd></div>').join('') + (p.material ? '<div><dt>Material</dt><dd>' + esc(p.material) + '</dd></div>' : '') + '</dl></div>' +
    '<div><h2>The fit</h2><p>' + (p.version === 'Player Version' ? 'Player Version jerseys generally have a slimmer, athletic fit. If you like a more relaxed fit, consider sizing up.' : 'Measure a shirt that fits you well and we’ll tell you which size to pick.') + '</p><p>Fit varies by manufacturer, season and model.</p><button type="button" class="link" data-size-guide>Find your size</button></div>' +
    '<div><h2>Your order</h2><p>WhatsApp opens with your jersey, version, size, quantity and price typed out.</p><p>Your order is confirmed only after you send the message and we reply.</p><a class="link question" target="_blank" rel="noopener" href="' + esc(waLink(store.whatsappNumber, questionMessage(p))) + '">Ask a question about this jersey</a></div></section>' +
    '<section class="reviews" data-reviews aria-labelledby="reviews-title" hidden><div class="review-sum"><h2 class="big" id="reviews-title">Reviews</h2><div data-review-sum></div><button type="button" class="btn btn-line" data-write-open aria-expanded="false" aria-controls="write-review" data-write-auth hidden>Write a review</button></div><div>' + writeReview(root) + '<ul class="review-list" data-review-list></ul><p class="error" role="alert" data-review-error></p><button type="button" class="btn btn-line" data-review-more hidden>Show more reviews</button></div></section>' +
    (exeqra ? '<section class="block related" data-related aria-busy="true"><h2 class="big">You might also like</h2><div class="grid four">' + skelCards(4) + '</div></section>' : related.length ? '<section class="block related"><h2 class="big">' + (siblings.length ? 'More jerseys' : 'You might also like') + '</h2><div class="grid four">' + related.map(x => card(root, x, { heading: 'h3', sizes: '(min-width:900px) 25vw, 50vw' })).join('') + '</div></section>' : '') +
    '<section class="block recent" data-recent aria-labelledby="recent-title" hidden><h2 class="big" id="recent-title">Recently viewed</h2><div class="grid four"></div></section>' +
    (p.soldOut ? '' : '<div class="sticky" data-sticky inert><div><strong' + (exeqra ? ' aria-busy="true"><span class="skel-line skel-buy-price" aria-hidden="true"></span>' : '>' + money(p.price)) + '</strong><span data-sticky-size>Select a size</span></div><button type="button" class="btn btn-gold" data-sticky-order>Order now</button></div>') +
    '<dialog id="zoom" class="zoom" aria-label="' + esc(p.name) + ' photo">' + closeBtn('Close photo') + '<div class="zoom-scroll" tabindex="0"><img alt="' + esc(p.name) + ' jersey, enlarged"></div></dialog>';
  const offer = { '@type': 'Offer', url: p.url, price: String(p.price), priceCurrency: store.currency, itemCondition: undefined, seller: { '@id': site + '#store', '@type': 'Organization', name: store.brandName } };
  if (p.stockStatus) offer.availability = 'https://schema.org/' + { in_stock: 'InStock', low_stock: 'LimitedAvailability', out_of_stock: 'OutOfStock' }[p.stockStatus]; // stock is otherwise unknown, so nothing is claimed
  const desc = p.name + ' jersey, ' + (p.version ? p.version + ', ' : '') + money(p.price) + '. ' + (p.look ? p.look.split('. ')[0].replace(/\.$/, '') + '. ' : '') + 'Sizes ' + sizeRange + '. Order on WhatsApp.';
  add(p.path, shell({ path: p.path, type: 'product', title: p.name + ' Jersey' + (p.version ? ', ' + p.version : '') + ' | ' + store.brandName, description: desc, main, image: p.photos[0] ? p.photos[0].base + '-share.jpg' : undefined, section: cat.slug + '/',
    jsonld: [{ '@type': 'Product', name: p.name + ' jersey', sku: 'R99-' + p.id, image: p.photos.map(x => site + x.base + '-' + x.widths.at(-1) + '.webp'), description: desc, category: p.category + ' jerseys', color: p.colour || undefined, size: store.sizes, url: p.url, offers: offer }, crumbLD(trail)] }));
}

/* Matchday Specials ------------------------------------------------------ */
{ // Campaigns, statuses and ordering come live from GET /api/matchday (server clock) and the EXEQRA catalogue: js/matchday.js.
  const main = '<div class="matchday" data-matchday>' +
    '<section class="md-hero" aria-labelledby="md-title"><div class="md-hero-copy"><p class="md-kicker">Relicz99 · Choose your side. Wear your colours.</p>' +
    '<h1 class="md-title" id="md-title"><span>Matchday</span> <span>Specials</span></h1>' +
    '<p class="md-sub">Your team. Your colours. Your matchday.</p>' +
    '<p class="md-support">Get match-ready with exclusive offers on selected team jerseys.</p>' +
    '<div class="ctas"><a class="btn btn-gold" href="#active-matches" data-md-cta>Explore active matches' + icon.arrow + '</a></div></div>' +
    '<div class="md-hero-art" aria-hidden="true"><span class="md-hero-vs">VS</span><span class="md-hero-ring"></span><span class="md-hero-line"></span></div></section>' +
    '<p class="sr" role="status" data-md-status>Loading matchday campaigns</p>' +
    '<div class="md-loading" data-md-loading aria-hidden="true"><div class="md-skel"></div><div class="md-skel"></div></div>' +
    '<section class="md-section md-active" id="active-matches" tabindex="-1" aria-labelledby="md-active-title" hidden><div class="md-head"><p class="md-kicker">Live now</p><h2 class="big" id="md-active-title">Active matches</h2><p class="md-note">Pick your side. Each active match has its own 15% coupon for its jerseys.</p></div><div class="md-list" data-md-active></div></section>' +
    '<section class="md-section md-upcoming" id="upcoming-matches" tabindex="-1" aria-labelledby="md-upcoming-title" hidden><div class="md-head"><p class="md-kicker">On the fixture list</p><h2 class="big" id="md-upcoming-title">Next 5 upcoming matches</h2><p class="md-note">Each matchday offer opens 5 days before kickoff.</p></div><div class="md-list" data-md-upcoming></div></section>' +
    '<section class="md-section md-closed" id="closed-matches" tabindex="-1" aria-labelledby="md-closed-title" hidden><div class="md-head"><p class="md-kicker">Full time</p><h2 class="big" id="md-closed-title">Closed matches</h2><p class="md-note">These matchday offers have ended. Jerseys still in stock are listed at their normal price.</p></div><div class="md-list" data-md-closed></div><button type="button" class="btn btn-line md-more" data-md-more hidden>Show more</button></section>' +
    '<div class="empty md-empty" data-md-empty hidden><h2>No matchday campaigns right now</h2><p>New matchday offers appear here before big fixtures. Every jersey we list is in the shop.</p><div class="ctas"><a class="btn" href="../jerseys/">Shop all jerseys</a></div></div>' +
    '<div class="empty md-empty" data-md-failed hidden><h2>Matchday Specials didn’t load</h2><p>Check your connection and try again.</p><div class="ctas"><button type="button" class="btn" data-md-retry>Try again</button><a class="btn btn-line" href="../jerseys/">Shop all jerseys</a></div></div>' +
    '<p class="md-foot-note">Matchday offers open 5 days before kickoff and close at the end of the day after the match. Kickoff times are shown in your local time. Sign in to apply a matchday coupon in your bag. Opening WhatsApp sends an enquiry; your order is confirmed only after you send the message and we reply.</p>' +
    '</div>';
  add('matchday-specials/', shell({ path: 'matchday-specials/', script: 'matchday', active: 'matchday-specials/', title: 'Matchday Specials: 15% Off Team Jerseys for Big Fixtures | ' + store.brandName, description: 'Choose your side. Wear your colours. Matchday Specials from ' + store.brandName + ': 15% off selected team jerseys while each match campaign is live. Pick your team, choose your size and order on WhatsApp.', main,
    jsonld: [crumbLD([['Home', ''], ['Matchday Specials', 'matchday-specials/']]), { '@type': 'CollectionPage', name: 'Matchday Specials', url: site + 'matchday-specials/', description: 'Matchday offers on selected team jerseys from ' + store.brandName + '.' }] }));
}


/* Admin: Matchday Campaigns ------------------------------------------------ */
{ // Private console for admins (Users.role === 'admin'). Not indexed, not in the sitemap, not linked from the navigation.
  const signin = '<div class="signin hub-signin adm-signin" data-admin-state="out" hidden><div class="signin-why"><p class="hub-kicker">Relicz99 admin</p><h1 class="big" tabindex="-1">Sign in to admin</h1><p>Sign in with an admin account to continue.</p><p role="status" data-say="out"></p></div>' +
    '<div class="signin-ways hub-card"><h2 class="hub-card-title">Welcome</h2><button type="button" class="btn btn-line btn-full" data-google>' + googleMark + '<span data-label>Continue with Google</span></button><p class="error" role="alert" data-say="google"></p>' +
    '<div class="pick-tabs" role="group" aria-label="Or sign in with"><button type="button" data-way="email" aria-pressed="true">Email link</button><button type="button" data-way="phone" aria-pressed="false">Phone</button></div>' +
    '<div data-way-panel="email"><form data-email-form novalidate><p data-email-help>We’ll email you a link that signs you in. No password needed.</p>' + field('adm-email', 'email', 'Email', 'type="email" autocomplete="email" inputmode="email" maxlength="254"') + '<button class="btn btn-gold btn-full">Email me a link</button></form>' +
      '<div class="signin-sent" data-link-sent tabindex="-1" hidden><p><strong>Check your email.</strong> We sent a sign-in link to <span data-sent-to></span>. Open it on this device. If you don’t see it, look in spam.</p><button type="button" class="link" data-link-again>Use another email or send again</button></div></div>' +
    '<div data-way-panel="phone" hidden><form data-phone-form novalidate><p>We’ll text you a 6-digit code. Your operator’s SMS charges may apply.</p>' + field('adm-phone', 'phone', 'Mobile number', 'type="tel" autocomplete="tel" maxlength="20"', { before: plus91 }) + '<button class="btn btn-gold btn-full">Text me a code</button></form>' +
      '<form data-code-form novalidate hidden><p>Enter the code we sent to <strong data-code-to></strong>.</p>' + field('adm-sms-code', 'code', '6-digit code', 'type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7"') + '<p class="error" role="alert" data-say="code"></p><button class="btn btn-gold btn-full">Sign in</button><div class="signin-more"><button type="button" class="link" data-code-again>Send again</button><button type="button" class="link" data-code-back>Use another number</button></div></form><div data-robot-check></div></div>' +
    '<p class="fine">Sign-in is run by Google’s Firebase. <a href="../help/#privacy">How we use your details</a></p></div></div>';
  const main = '<div class="adm">' +
    '<div class="adm-wait" data-admin-state="loading"><p role="status">Checking your access…</p><noscript><p>Turn on JavaScript to use the admin console.</p></noscript></div>' +
    signin +
    '<section class="adm-denied" data-admin-state="denied" hidden><p class="hub-kicker">Relicz99 admin</p><h1 class="big" tabindex="-1">Admin access required</h1><p>You’re signed in as <strong data-denied-as></strong>, but this account isn’t an admin. Ask the store owner if you need access.</p><div class="ctas"><a class="btn" href="../">Back to the shop</a><button type="button" class="btn btn-line" data-sign-out>Sign out</button></div></section>' +
    '<section class="adm-error" data-admin-state="error" hidden><h1 class="big">The admin console couldn’t load</h1><p class="error" role="alert" data-load-error></p><button type="button" class="btn btn-line" data-admin-retry>Try again</button></section>' +
    '<section class="adm-console" data-admin-state="in" hidden aria-labelledby="adm-title">' +
      '<header class="adm-head"><div><h1 class="big" id="adm-title" tabindex="-1">Matchday Campaigns</h1></div><div class="adm-head-do"><button type="button" class="btn btn-gold" data-new-campaign>+ New Campaign</button></div></header>' +
      '<p class="adm-banner" role="alert" data-write-banner hidden></p><p class="adm-flash" role="status" data-flash hidden></p>' +
      '<div class="adm-tools"><label class="adm-search">Search<input type="search" data-admin-search placeholder="Match, team, competition or coupon" autocomplete="off"></label>' +
        '<div class="adm-filters" role="group" aria-label="Filter by status" data-admin-filters>' + ['ALL', 'ACTIVE', 'UPCOMING', 'CLOSED', 'CANCELLED'].map((s, i) => '<button type="button" data-status-filter="' + s + '" aria-pressed="' + (i === 0) + '">' + (s === 'ALL' ? 'All' : s[0] + s.slice(1).toLowerCase()) + ' <span data-count="' + s + '"></span></button>').join('') + '</div></div>' +
      '<div class="adm-list" data-admin-list aria-live="polite"></div>' +
    '</section>' +
    '<dialog class="adm-drawer" data-admin-drawer aria-labelledby="adm-drawer-title"><form data-campaign-form novalidate>' +
      '<div class="drawer-head"><h2 id="adm-drawer-title" data-drawer-title>New campaign</h2>' + closeBtn('Close campaign') + '</div>' +
      '<div class="adm-form-body">' +
        '<p class="adm-banner" role="alert" data-form-error hidden></p>' +
        '<fieldset class="adm-fs"><legend>Match</legend><div class="adm-grid">' +
          '<div class="field adm-wide"><label for="adm-title-in">Match title</label><input id="adm-title-in" name="match_title" maxlength="120" required><p class="error" data-error="match_title" role="alert"></p></div>' +
          '<div class="field"><label for="adm-slug">Slug <span data-slug-note>auto-generated from the title</span></label><input id="adm-slug" name="slug" maxlength="120" readonly><p class="error" data-error="slug" role="alert"></p></div>' +
          '<div class="field"><label for="adm-cid">Campaign id <span>optional</span></label><input id="adm-cid" name="campaign_id" maxlength="80" readonly><p class="error" data-error="campaign_id" role="alert"></p></div>' +
          '<div class="field"><label for="adm-home">Home team</label><input id="adm-home" name="home_team" maxlength="80" required><p class="error" data-error="home_team" role="alert"></p></div>' +
          '<div class="field"><label for="adm-away">Away team</label><input id="adm-away" name="away_team" maxlength="80" required><p class="error" data-error="away_team" role="alert"></p></div>' +
          '<div class="field adm-wide"><label for="adm-comp">Competition</label><input id="adm-comp" name="competition" maxlength="80" list="adm-comps"><datalist id="adm-comps"><option value="Premier League"><option value="La Liga"><option value="Serie A"><option value="Bundesliga"><option value="Ligue 1"></datalist></div>' +
        '</div></fieldset>' +
        '<fieldset class="adm-fs"><legend>Schedule <span>India time (IST)</span></legend><div class="adm-grid">' +
          '<div class="field"><label for="adm-kick">Kickoff (IST)</label><input id="adm-kick" name="kickoff_at" type="datetime-local" required><p class="error" data-error="kickoff_at" role="alert"></p></div>' +
          '<div class="adm-default"><button type="button" class="btn btn-line" data-default-window>Default window (−5d / +1d IST)</button></div>' +
          '<div class="field"><label for="adm-opens">Opens at (IST)</label><input id="adm-opens" name="opens_at" type="datetime-local" required><p class="error" data-error="opens_at" role="alert"></p></div>' +
          '<div class="field"><label for="adm-closes">Closes at (IST)</label><input id="adm-closes" name="closes_at" type="datetime-local" required><p class="error" data-error="closes_at" role="alert"></p></div>' +
        '</div><label class="adm-check adm-cancel" data-cancel-row hidden><input type="checkbox" name="is_cancelled"> <span>Cancelled: hide this campaign and switch off its offer</span></label></fieldset>' +
        '<fieldset class="adm-fs"><legend>Jerseys</legend><p class="adm-help">Pick the jerseys for each side. Stock counts are live from EXEQRA.</p><p class="error" data-error="products" role="alert"></p>' +
          '<div class="adm-pickers"><div class="adm-picker" data-picker="home"><h3>Home side <span data-pick-count="home"></span></h3><input type="search" data-pick-search="home" placeholder="Search jerseys or teams" aria-label="Search home side jerseys" autocomplete="off"><ul class="adm-products" data-pick-list="home"></ul></div>' +
          '<div class="adm-picker" data-picker="away"><h3>Away side <span data-pick-count="away"></span></h3><input type="search" data-pick-search="away" placeholder="Search jerseys or teams" aria-label="Search away side jerseys" autocomplete="off"><ul class="adm-products" data-pick-list="away"></ul></div></div></fieldset>' +
        '<fieldset class="adm-fs"><legend>Coupon</legend>' +
          '<div class="adm-modes" role="radiogroup" aria-label="Coupon"><label class="adm-check"><input type="radio" name="coupon_mode" value="new" checked> <span>Create new Matchday coupon</span></label><label class="adm-check"><input type="radio" name="coupon_mode" value="existing"> <span>Link existing coupon</span></label></div>' +
          '<div class="adm-grid" data-coupon-new><div class="field"><label for="adm-code">Coupon code</label><input id="adm-code" name="coupon_code" maxlength="24" autocapitalize="characters" spellcheck="false"><p class="error" data-error="coupon_code" role="alert"></p></div>' +
          '<div class="field"><label for="adm-pct">Discount %</label><input id="adm-pct" name="discount_value" type="number" min="1" max="100" step="1" value="15"><p class="error" data-error="discount_value" role="alert"></p></div>' +
          '<div class="field adm-wide"><label for="adm-desc">Description <span>optional</span></label><input id="adm-desc" name="coupon_description" maxlength="240" placeholder="15% off eligible Matchday jerseys"></div>' +
          '<p class="adm-help adm-wide">The coupon runs for the campaign window and covers the jerseys picked above.</p></div>' +
          '<div class="field" data-coupon-existing hidden><label for="adm-coupon-pick">Existing coupon</label><select id="adm-coupon-pick" name="coupon_id"></select><p class="error" data-error="coupon" role="alert"></p></div>' +
        '</fieldset>' +
      '</div>' +
      '<div class="adm-form-foot"><button type="button" class="btn btn-line" data-drawer-close>Cancel</button><button class="btn btn-gold" data-save><span data-label>Save campaign</span></button></div>' +
    '</form></dialog>' +
  '</div>';
  add('admin/', adminShell({ path: 'admin/', section: 'campaigns', title: 'Admin: Matchday Campaigns | ' + store.brandName, description: 'Relicz99 admin.', main }), false);
}

/* Account --------------------------------------------------------------- */
{ // Rewards don't exist yet, and sign-in only once it's set up. This page explains them, says so plainly, and shows what the browser itself has saved.
  const rewards = [['₹75', 'A friend’s first order', 'Added once their first order is placed and confirmed.'], ['₹50', 'A review with a photo', 'For a jersey you bought from us, once we’ve checked it.'], ['₹100', 'Your birthday', 'Once a year.'], ['Varies', 'Special campaigns', 'The amount is shown with each one.']];
  const main = '<div class="list-top"><div class="list-title">' + crumbs('../', [['Home', ''], ['Account and rewards', 'account/']]) + '<h1 class="big">Account and rewards</h1>' + (auth ? '<p>Your details and orders, and how rewards will work once they open.</p>' : '<p data-auth-intro="on" hidden>Your details and orders, and how rewards will work once they open.</p><p data-auth-intro="off" hidden>Accounts and rewards aren’t open yet. Here’s how they’ll work, and what this browser has saved for you.</p>') + '</div></div>' + (auth ? memberArea() : memberArea().replace('<section class="member" data-member', '<section class="member" data-member data-auth-pending')) +
    '<section class="wallet hub-panel" data-panel="wallet" id="wallet" aria-labelledby="wallet-title"><div class="wallet-now"><h2 id="wallet-title">Relicz99 wallet</h2><p class="wallet-sum" data-wallet-sum>₹0</p><p class="wallet-pending" data-wallet-pending hidden></p><p data-wallet-note><strong>Opening soon.</strong> Store credit in rupees, with no points or tiers. You can’t earn or spend it yet.</p><ul class="wallet-entries" data-wallet-entries hidden></ul></div>' +
    '<ul class="rewards">' + rewards.map(([sum, what, how]) => '<li><strong>' + sum + '</strong><div><h3>' + what + '</h3><p>' + how + '</p></div></li>').join('') + '</ul><p class="wallet-terms">Every reward will show its expiry date and the smallest order you can use it on.</p></section>' +
    '<section class="refer hub-panel" data-panel="wallet" aria-labelledby="refer-title"><h2 class="big" id="refer-title">Bring a friend</h2><div class="refer-share" data-refer-share hidden><p class="hub-kicker">Refer &amp; earn</p><h3 class="refer-share-title">Share your link, earn store credit</h3><p class="refer-share-lead">Share your link with a friend. Your friend gets <strong>₹50 store credit</strong> and you get <strong>₹75 store credit</strong> once their first order is placed and confirmed. One time for each friend you refer.</p><div class="refer-link"><label class="sr" for="refer-link">Your referral link</label><input id="refer-link" class="refer-link-field" type="text" readonly value="" data-refer-link spellcheck="false"><button type="button" class="btn btn-gold refer-copy" data-refer-copy><span data-label>Copy link</span></button></div><div class="refer-share-foot"><p class="refer-code">Your code <strong data-refer-code></strong></p><a class="btn refer-wa" data-refer-wa target="_blank" rel="noopener" href="https://wa.me/"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 11.8a8.5 8.5 0 0 1-12.6 7.4L3 20.5l1.3-4.7a8.5 8.5 0 1 1 16.2-4Z"/><path class="fill" d="M8.7 8.2c.2-.5.4-.5.7-.5h.5c.2 0 .3.1.4.4l.7 1.6c.1.2.1.4-.1.6l-.5.6c-.2.2-.2.4 0 .6.5.9 1.2 1.6 2.1 2.1.2.1.4.1.6-.1l.7-.8c.2-.2.4-.2.6-.1l1.5.7c.3.1.4.2.4.4 0 .3-.2 1.1-.7 1.5-.5.5-1.2.7-2 .5-1.1-.2-2.4-.9-3.6-2.1-1.3-1.2-2.1-2.6-2.3-3.7-.2-.8 0-1.5.5-2Z"/></svg>Share on WhatsApp</a></div><p class="refer-status" role="status" data-refer-status></p></div><div class="refer-cols"><p class="refer-sum"><strong>₹50</strong> store credit for your friend</p><p class="refer-sum"><strong>₹75</strong> store credit for you, once their first order is confirmed</p></div><div class="refer-how"><ol><li><h3>Share your link</h3><p>You’ll get a code and link of your own when ' + (auth ? 'rewards' : '<span data-auth-word="on" hidden>rewards</span><span data-auth-word="off">accounts</span>') + ' open.</p></li><li><h3>They sign in and order</h3><p>Your friend signs in with Google from your link, then places their first order.</p></li><li><h3>It’s confirmed</h3><p>Once their first order is placed and confirmed, ₹50 goes to them and ₹75 to you.</p></li></ol><p>For new customers’ first orders only. Your own code won’t work on your own order.</p><p class="came-from" data-came-from hidden>You came here with referral code <strong></strong>. We’ll include it in your WhatsApp order.</p></div></section>' +
    '<section class="mine hub-panel" data-panel="saved" id="saved" aria-labelledby="mine-title"><h2 class="big" id="mine-title" tabindex="-1">Saved on this device</h2><p class="drawer-error" role="status" data-local-error></p><div class="mine-cols"><div><h3>Your bag</h3><div data-my-bag></div></div><div><h3>Orders opened in WhatsApp</h3><div data-my-enquiries></div></div></div><h3>Saved jerseys</h3><div data-my-saved></div><p class="mine-end"><button type="button" class="link" data-forget-all hidden>Delete everything saved in this browser</button></p><noscript><p>Turn on JavaScript to see your bag and saved jerseys.</p></noscript></section>';
  add('account/', shell({ path: 'account/', script: 'account', active: 'account/', title: 'Account and Rewards | ' + store.brandName, description: auth ? 'Sign in to ' + store.brandName + ' for your delivery details and orders, and see how store credit and referrals will work.' : 'How ' + store.brandName + ' store credit and referrals will work, plus your bag, saved jerseys and orders opened in WhatsApp on this device.', main, jsonld: [crumbLD([['Home', ''], ['Account and rewards', 'account/']])] }));
}

/* Curated collections ---------------------------------------------------- */
{ // One page for every collection: js/collection.js fills it from ?slug=, or lists every EXEQRA collection when there is no slug. Not indexed, because the page itself is empty until then.
  const main = '<div class="list-top collection-top"><div class="list-title">' + crumbs('../', [['Home', ''], ['Collections', 'collections/']]) + '<h1 class="big" data-collection-name>Collections</h1><p data-collection-text></p></div><div class="collection-banner" data-collection-banner hidden></div></div><div class="collection">' +
    '<div data-state="loading" aria-busy="true"' + (exeqra ? '' : ' hidden') + '><p class="sr" role="status">Loading collections</p><div class="collections-grid" data-skel-index aria-hidden="true">' + skelTiles(6) + '</div><div data-skel-one hidden><div class="skel-line skel-count" aria-hidden="true"></div><div class="grid four" aria-hidden="true">' + skelCards(8) + '</div></div><script>if(new URLSearchParams(location.search).get("slug")){document.querySelector("[data-skel-index]").hidden=true;document.querySelector("[data-skel-one]").hidden=false}<\/script></div>' +
    '<div data-state="index" hidden><div class="collections-grid" data-collections-index></div></div>' +
    '<div data-state="ready" hidden><p class="collection-count" role="status" data-collection-count></p><div class="grid four" data-collection-grid></div></div>' +
    '<div class="empty" data-state="gone"' + (exeqra ? ' hidden' : '') + '><h2>This collection isn’t open</h2><p>It may have ended, or the link may be out of date. Every jersey we list is still in the shop.</p><div class="ctas"><a class="btn" href="../jerseys/">Shop all jerseys</a><a class="btn btn-line" href="./">See all collections</a></div></div>' +
    '<div class="empty" data-state="failed" hidden><h2>Collections didn’t load</h2><p>Check your connection and try again, or see every jersey we list.</p><div class="ctas"><button type="button" class="btn" data-collection-retry>Try again</button><a class="btn btn-line" href="../jerseys/">Shop all jerseys</a></div></div></div>';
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
    '<section id="privacy"><h2>Privacy</h2><div><p>' + (auth ? 'You can shop without an account. ' : '') + (ga4 ? 'This website uses Google Analytics 4 to understand page visits and shopping activity, like product views, bag actions and WhatsApp enquiries. There are no ad-retargeting pixels.' : 'This website has no analytics or advertising trackers.') + ' Your bag, saved jerseys, recently viewed jerseys, codes and the orders you open in WhatsApp are kept in your own browser. We can’t see them. You can delete them on the <a href="../account/">account page</a>.</p>' + (auth ? '<p>If you sign in, Google’s Firebase checks it’s you, using your Google account, email or phone number. Phone sign-in also uses Google reCAPTCHA to stop robots. Our store server then keeps your name, email, phone number, delivery address, orders and reviews. To have them deleted, message us on WhatsApp.</p>' : '') + (exeqra ? '<p>To show current prices, stock and reviews, pages ask our store server for them. A search or filter you use is part of that request.</p>' : '') + '<p>If you arrive from a friend’s or creator’s link, its code is kept for 30 days and added to the WhatsApp message you send. You can remove it in your bag.</p><p>If you add your name, PIN code, number or email to a message, they go only into the WhatsApp message you choose to send. ' + (auth ? 'That message isn’t saved to your account.' : 'The website doesn’t store them.') + ' WhatsApp and Instagram handle your messages under their own privacy policies.</p><p>The site is hosted on Vercel, which logs visitors’ IP addresses for security.</p></div></section>' +
    '<section id="about"><h2>About</h2><div><p>' + esc(store.brandName) + ' specialises in Player Version jerseys: football clubs, India cricket and Formula 1. Every order is a conversation with the store on WhatsApp.</p><p><a href="' + esc(generalChat) + '" target="_blank" rel="noopener">WhatsApp ' + esc(store.whatsappDisplay) + '</a><br><a href="' + esc(store.instagramUrl) + '" target="_blank" rel="noopener">Instagram ' + esc(store.instagramHandle) + '</a></p></div></section></div>';
  add('help/', shell({ path: 'help/', title: 'Ordering, Sizes and Delivery Help | ' + store.brandName, description: 'How to order a jersey from ' + store.brandName + ' on WhatsApp, how to choose your size, and how to ask about delivery and returns.', main, jsonld: [{ '@type': 'FAQPage', mainEntity: faq.flatMap(([, , qs]) => qs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }))) }, crumbLD([['Home', ''], ['Help', 'help/']])] }));
  add('404.html', shell({ path: '404.html', root: new URL(site).pathname, noindex: true, title: 'Page not found | ' + store.brandName, description: 'This page doesn’t exist.', main: '<div class="lost"><h1 class="big">That page isn’t here</h1><p>The jersey may have moved. Search for your team or see everything we list.</p><div class="ctas"><a class="btn" href="' + new URL(site).pathname + 'jerseys/">Shop jerseys</a><a class="btn btn-line" role="button" data-open="search" href="' + new URL(site).pathname + 'jerseys/">Search</a></div></div>' }), false);
}

/* Search index, sitemap, robots ------------------------------------------ */
const write = (f, s) => { fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true }); fs.writeFileSync(path.join(OUT, f), s); };
// Only codes that are switched on are published. Anyone can read this file, so don't put a secret code in it.
write('assets/coupons.json', JSON.stringify(coupons.filter(c => c.enabled)));
write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' + pages.filter(p => p.indexed).map(({ file }) => { const p = products.find(x => x.path === file); return '  <url><loc>' + site + file + '</loc>' + (p ? p.photos.map(x => '<image:image><image:loc>' + site + x.base + '-' + x.widths.at(-1) + '.webp</image:loc></image:image>').join('') : '') + '</url>'; }).join('\n') + '\n</urlset>\n');
write('robots.txt', 'User-agent: *\nAllow: /\n\nSitemap: ' + site + 'sitemap.xml\n');

// Remove pages for products that no longer exist.
const jerseyDir = path.join(OUT, 'jerseys');
for (const d of fs.readdirSync(jerseyDir, { withFileTypes: true })) if (d.isDirectory() && !slugs.has(d.name)) fs.rmSync(path.join(jerseyDir, d.name), { recursive: true });
console.log('Built ' + pages.length + ' pages for ' + products.length + ' jerseys.');
