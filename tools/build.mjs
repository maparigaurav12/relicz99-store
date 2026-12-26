// Turns data/products.json and data/store.json into the static pages GitHub Pages serves.
// Run "npm run build" after editing either file. Output pages are committed; don't edit them by hand.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { esc, money, initials, waLink, orderForm, questionMessage, requestMessage, requestLabel, normalise } from '../js/shared.js';

const DATA = process.env.DATA_DIR || 'data', OUT = process.env.OUT_DIR || '.';
const readJSON = (f, dir = DATA) => JSON.parse(fs.readFileSync(path.join(dir, f)));
const store = readJSON('store.json');
const manifest = readJSON('images.json', 'data');
const site = store.siteUrl.replace(/\/?$/, '/');
const version = f => f + '?v=' + crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex').slice(0, 8);

const products = readJSON('products.json').map(p => ({
  ...p,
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
const byId = id => products.find(p => p.id === id);
const categories = store.categories.map(c => ({ ...c, items: products.filter(p => p.category === c.name) })).filter(c => c.items.length);
const teams = [...new Set(products.map(p => p.team))].map(name => ({ name, items: products.filter(p => p.team === name) }));
const priceText = items => { const a = items.map(p => p.price), lo = Math.min(...a), hi = Math.max(...a); return lo === hi ? money(lo) : 'from ' + money(lo); };
const count = n => n + (n === 1 ? ' jersey' : ' jerseys');
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
const sizeRange = store.sizes[0] + ' to ' + store.sizes.at(-1);
const onSale = p => p.compareAtPrice > p.price;
const terms = p => normalise([p.name, p.team, p.category, p.season, p.kit, p.colour, (store.teamAliases[p.team] || []).join(' '), p.category === 'Football' && !p.kit ? 'home' : ''].join(' '));

/* Pieces --------------------------------------------------------------- */
const priceHTML = p => '<span class="price">' + (onSale(p) ? '<span class="sr">Now </span>' : '') + money(p.price) + (onSale(p) ? ' <s><span class="sr">was </span>' + money(p.compareAtPrice) + '</s> <span class="off">' + Math.round((1 - p.price / p.compareAtPrice) * 100) + '% off</span>' : '') + '</span>';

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
    (p.soldOut ? '<span class="flag">Sold out</span>' : onSale(p) ? '<span class="flag">Sale</span>' : '') + '</div>' +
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
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h18M3 16h18"/></svg>',
  chevron: '<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9.5 6 6 6-6"/></svg>',
  check: '<svg class="check" viewBox="0 0 24 24" aria-hidden="true"><path d="m4.500 12.500 5 5 10-11"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19"/></svg>'
};
const closeBtn = label => '<button type="button" class="icon" data-close aria-label="' + label + '">' + icon.close + '</button>';
const generalChat = waLink(store.whatsappNumber, 'Hi! I have a question about your jerseys.');

function shell({ path: pagePath, root = '../'.repeat(pagePath.split('/').length - 1), title, description, main, jsonld = [], image = 'assets/share.jpg', type = 'website', listing = false, noindex = false, active = '', section = '', preload = '' }) {
  const canonical = site + pagePath;
  const nav = cls => [...categories.map(c => [c.slug + '/', c.label]), ['jerseys/', 'All jerseys']].map(([href, label]) => '<a href="' + root + href + '"' + (active === href ? ' aria-current="page"' : section === href ? ' aria-current="true"' : '') + (cls ? ' class="' + cls + '"' : '') + '>' + label + '</a>').join('');
  return '<!DOCTYPE html>\n<html lang="en-IN" data-root="' + root + '">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n' +
    '<title>' + esc(title) + '</title>\n<meta name="description" content="' + esc(description) + '">\n' +
    (noindex ? '<meta name="robots" content="noindex">\n' : '<link rel="canonical" href="' + canonical + '">\n') +
    '<meta property="og:site_name" content="' + esc(store.brandName) + '">\n<meta property="og:type" content="' + type + '">\n<meta property="og:title" content="' + esc(title) + '">\n<meta property="og:description" content="' + esc(description) + '">\n<meta property="og:url" content="' + canonical + '">\n<meta property="og:image" content="' + site + image + '">\n<meta property="og:locale" content="en_IN">\n<meta name="twitter:card" content="summary_large_image">\n' +
    '<meta name="theme-color" content="#100f0d">\n<link rel="icon" href="' + root + 'assets/icon.svg" type="image/svg+xml">\n<link rel="apple-touch-icon" href="' + root + 'assets/icon-180.png">\n' +
    '<link rel="preload" href="' + root + 'assets/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>\n' + preload +
    '<link rel="stylesheet" href="' + root + version('css/style.css') + '">\n<link rel="modulepreload" href="' + root + 'js/shared.js">\n<script type="module" src="' + root + version('js/script.js') + '"><\/script>\n' +
    (listing ? '<script type="module" src="' + root + version('js/listing.js') + '"><\/script>\n' : '') +
    jsonld.map(d => '<script type="application/ld+json">' + JSON.stringify({ '@context': 'https://schema.org', ...d }).replace(/</g, '\\u003c') + '<\/script>\n').join('') +
    '</head>\n<body>\n<a class="skip" href="#main">Skip to content</a>\n' +
    '<header class="top"><a class="brand" href="' + (root || './') + '" aria-label="' + esc(store.brandName) + ' home">RELICZ<span>99</span></a>' +
    '<nav class="top-nav" aria-label="Main">' + nav() + '</nav>' +
    '<div class="top-actions"><a class="search-open" href="' + root + 'jerseys/" data-open="search" role="button" aria-label="Search">' + icon.search + '<span>Search</span></a>' +
    '<a class="icon" href="' + esc(generalChat) + '" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">' + icon.chat + '</a>' +
    '<button type="button" class="icon menu-open" data-open="menu" aria-label="Menu">' + icon.menu + '</button></div></header>\n' +
    '<main id="main">\n' + main + '\n</main>\n' +
    '<footer class="foot"><div class="foot-grid"><div class="foot-brand"><a class="brand" href="' + (root || './') + '">RELICZ<span>99</span></a><p>Player Version football, cricket and Formula 1 jerseys, ordered directly on WhatsApp.</p></div>' +
    '<nav aria-label="Shop"><h2>Shop</h2>' + nav() + '</nav>' +
    '<nav aria-label="Help"><h2>Help</h2><a href="' + root + 'help/#ordering">How to order</a><a href="' + root + 'help/#versions-explained">Player vs Fan Version</a><a href="' + root + 'help/#sizing">Sizes</a><a href="' + root + 'help/#delivery">Delivery and returns</a><a href="' + root + 'help/#privacy">Privacy</a><a href="' + root + 'help/#about">About</a></nav>' +
    '<div><h2>Talk to us</h2><a href="' + esc(generalChat) + '" target="_blank" rel="noopener">WhatsApp ' + esc(store.whatsappDisplay) + '</a><a href="' + esc(store.instagramUrl) + '" target="_blank" rel="noopener">Instagram ' + esc(store.instagramHandle) + '</a></div></div>' +
    (pagePath ? '' : '<p class="foot-mark" aria-hidden="true">RELICZ<span>99</span></p>') + '<p class="foot-end">© ' + new Date().getFullYear() + ' ' + esc(store.brandName) + '</p></footer>\n' +
    '<dialog id="menu" class="sheet menu" aria-label="Menu"><div class="sheet-head"><span class="brand">RELICZ<span>99</span></span>' + closeBtn('Close menu') + '</div><div class="menu-body"><nav aria-label="Mobile">' + [...categories.map(c => [c.slug + '/', c.label, c.items.length]), ['jerseys/', 'All jerseys', products.length]].map(([href, label, n]) => '<a href="' + root + href + '"' + (active === href ? ' aria-current="page"' : section === href ? ' aria-current="true"' : '') + '>' + label + '<span>' + n + '<span class="sr"> jerseys</span></span></a>').join('') + '</nav>' +
    '<h2>Teams</h2><div class="chips strip">' + teams.map(t => '<a class="chip" href="' + teamHref(root, t) + '">' + esc(t.name) + '</a>').join('') + '</div>' +
    '<ul class="menu-help"><li><a href="' + root + 'help/#ordering">How to order</a></li><li><button type="button" data-versions>Player vs Fan Version</button></li><li><button type="button" data-size-guide>Size guide</button></li><li><a href="' + root + 'help/#delivery">Delivery and returns</a></li><li><a href="' + esc(store.instagramUrl) + '" target="_blank" rel="noopener">Instagram ' + esc(store.instagramHandle) + '</a></li></ul></div>' +
    '<div class="menu-foot"><a class="btn btn-full" href="' + esc(generalChat) + '" target="_blank" rel="noopener">' + icon.chat + 'Chat on WhatsApp</a></div></dialog>\n' +
    '<dialog id="search" class="sheet search" aria-label="Search jerseys"><form action="' + root + 'jerseys/" role="search"><label class="sr" for="q">Search by team, country or colour</label>' + icon.search + '<input id="q" name="q" type="search" placeholder="Team, country or colour" autocomplete="off" enterkeyhint="search">' + closeBtn('Close search') + '</form><div class="search-body"><p class="search-status" role="status" data-search-status></p><ul class="results" data-search-results></ul><div data-search-teams><h2>Teams</h2><div class="chips">' +
    teams.map(t => '<a class="chip" href="' + teamHref(root, t) + '">' + esc(t.name) + '</a>').join('') + '</div></div></div><p class="search-ask">Can’t see your team or kit? <a class="link" data-search-ask target="_blank" rel="noopener" href="' + esc(waLink(store.whatsappNumber, requestMessage())) + '">' + requestLabel() + '</a></p></dialog>\n' +
    sizeGuide() + versionsDialog() + '<dialog id="quick" class="quick-view" aria-labelledby="quick-title"><div data-quick-body></div>' + closeBtn('Close quick order') + '</dialog>\n</body>\n</html>\n';
}
const teamHref = (root, t) => root + (t.items.length === 1 ? t.items[0].path : 'jerseys/?team=' + encodeURIComponent(t.name));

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
  '<div class="hero-row"><p>Player Version jerseys for football, cricket and Formula 1, ' + priceText(products) + '. Pick your size and order on WhatsApp.</p><div class="ctas"><a class="btn btn-gold" href="jerseys/">Shop jerseys' + icon.arrow + '</a><a class="btn btn-ghost" href="#collections" data-scroll>Explore collections</a></div></div></section>\n' +

  '<section class="block" id="collections" tabindex="-1"><h2 class="big">Shop by sport</h2><div class="sports">' + categories.map(c => { const p = byId(c.cover) || c.items[0]; return '<a class="sport ' + c.slug + '" id="' + c.slug + '" href="' + c.slug + '/"><div class="sport-text"><h3>' + esc(c.label) + '</h3><p>' + count(c.items.length) + ', ' + priceText(c.items) + '</p></div><div class="sport-photo">' + img('', p, { sizes: '(min-width:700px) 45vw, 100vw', alt: '' }) + '</div>' + icon.arrow + '</a>'; }).join('') + '</div></section>\n' +

  (season.length ? '<section class="block season" id="collection"><div class="head"><h2 class="big">26/27 club jerseys</h2><a class="more" href="football/">See all ' + football.items.length + icon.arrow + '</a></div><div class="grid lead">' + season.map((p, i) => card('', p, { heading: 'h3', sizes: i ? '(min-width:900px) 24vw, 50vw' : '(min-width:900px) 46vw, 100vw' })).join('') + '</div></section>\n' : '') +

  '<section class="built" aria-labelledby="built-title"><h2 id="built-title">Player Version. <br><span>Built different.</span></h2>' +
  (built ? '<a class="built-photo" href="' + built.path + '">' + img('', built, { sizes: '(min-width:900px) 42vw, 100vw' }) + '</a>' : '') +
  '<div class="built-text"><p>' + esc(store.brandName) + ' specialises in Player Version jerseys. They generally have a slimmer, athletic cut than Fan Versions, with lightweight construction and match-inspired details.</p><a class="btn btn-gold caps" href="#player-vs-fan" data-scroll>Understand the difference' + icon.arrow + '</a></div></section>\n' +

  '<section class="block compare" id="player-vs-fan" tabindex="-1" aria-labelledby="pvf-title"><div class="compare-text"><h2 class="big" id="pvf-title">Player vs Fan Version</h2>' + versusNote + '<button type="button" class="btn btn-line" data-size-guide>Find your size</button></div>' + comparison('h3', false) + '</section>\n' +

  (cricket ? '<section class="india" aria-labelledby="india-title"><div class="india-text"><h2 class="big" id="india-title">One India, ' + (cricket.items.length === 3 ? 'three formats' : 'every format') + '</h2><ul>' + cricket.items.map(p => '<li><a href="' + p.path + '"><span>' + esc(p.kit || p.name) + '</span><span>' + money(p.price) + '</span>' + icon.arrow + '</a></li>').join('') + '</ul></div><div class="india-photos">' + cricket.items.map(p => '<a class="' + (p.photos[0]?.cut?.bleed ? 'back' : 'front') + '" href="' + p.path + '" tabindex="-1">' + img('', p, { sizes: '(min-width:900px) 32vw, 60vw' }) + '</a>').join('') + '</div></section>\n' : '') +

  (away.length ? '<section class="away" aria-labelledby="away-title"><div class="away-text"><h2 class="big" id="away-title">Away days</h2><a class="more" href="jerseys/?kit=' + store.awayRail + '">See all ' + away.length + icon.arrow + '</a><div class="rail-nav"><button type="button" class="icon" data-rail="-1" aria-label="Previous jerseys" disabled>' + icon.arrow + '</button><button type="button" class="icon" data-rail="1" aria-label="Next jerseys">' + icon.arrow + '</button></div></div><div class="rail strip" tabindex="0" role="region" aria-label="Away jerseys, scrolls sideways">' + away.map(p => card('', p, { heading: 'h3', sizes: '(min-width:1100px) 25vw, (min-width:700px) 34vw, 68vw' })).join('') + '</div></section>\n' : '') +

  '<section class="teams" id="teams" aria-labelledby="teams-title"><div class="teams-list"><h2 id="teams-title">Find your team</h2><ul>' + teams.map((t, i) => '<li><a href="' + teamHref('', t) + '" data-team-photo="' + i + '">' + esc(t.name) + '</a></li>').join('') + '</ul></div><div class="teams-photo" aria-hidden="true">' + teams.map((t, i) => '<div data-photo="' + i + '"' + (i ? '' : ' class="on"') + '>' + img('', t.items[0], { sizes: '34vw', alt: '' }) + '</div>').join('') + '</div></section>\n' +

  '<section class="block how" id="how"><div class="how-text"><h2 class="big">Order in one message</h2><ol><li><h3>Pick a jersey and size</h3><p>Every jersey is listed in sizes ' + sizeRange + '.</p></li><li><h3>Send it on WhatsApp</h3><p>Your order is already typed out. Just press send.</p></li><li><h3>Talk to the store</h3><p>We reply on ' + esc(store.whatsappDisplay) + ' to confirm availability and the details of your order.</p></li></ol><p class="how-price">' + priceLines.map(esc).join('. ') + '.</p></div>' +
  '<figure class="slip"><div class="slip-photo">' + img('', sample, { sizes: '(min-width:1000px) 26vw, 45vw', alt: '' }) + '</div><div class="slip-text"><figcaption>Your message, typed for you</figcaption><p class="slip-name">' + esc(sample.name) + '</p><dl>' +
    [['Size', store.sizes[2] || store.sizes[0]], ['Quantity', 1], ['Price', money(sample.price)], ['Season', sample.season], ['Version', sample.version]].filter(([, v]) => v).map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + esc(v) + '</dd></div>').join('') + '</dl><p class="slip-note">The jersey’s link is included, so we know exactly which one you want.</p></div></figure></section>\n' +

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
  const seasons = new Set(products.map(p => p.season).filter(Boolean)), tracksSizes = products.some(p => p.soldOut || p.soldOutSizes?.length);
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
listingPage({ slug: 'jerseys', h1: 'All jerseys', title: 'All Jerseys: Football, Cricket and F1 | ' + store.brandName, description: count(products.length) + ' from ' + teams.length + ' teams, ' + priceText(products) + '. Filter by team, colour or price and order on WhatsApp.', intro: esc(teams.length + ' teams, ' + priceText(products) + ', in sizes ' + sizeRange + '.'), items: products, trail: [['Home', ''], ['All jerseys', 'jerseys/']], banner: store.hero[2] });
for (const c of categories) {
  const names = [...new Set(c.items.map(p => p.team))], seasons = [...new Set(c.items.map(p => p.season).filter(Boolean))];
  const copy = {
    Football: ['Football jerseys', 'Football Jerseys ' + seasons.join(', ') + ': Club Shirts | ' + store.brandName, 'Player Version ' + seasons.join(', ') + ' club jerseys, including ' + list(names.slice(0, 3)) + ', ' + priceText(c.items) + '. Order on WhatsApp.', seasons.join(', ') + ' shirts from ' + names.length + ' clubs, ' + priceText(c.items) + ' each.'],
    Cricket: ['India cricket jerseys', 'India Cricket Jerseys: Test, T20 and ODI | ' + store.brandName, 'India national team cricket jerseys: ' + list(c.items.map(p => p.name)) + ', ' + priceText(c.items) + '. Order on WhatsApp.', list(c.items.map(p => p.name)) + ', ' + priceText(c.items) + ' each.'],
    'Formula 1': ['Formula 1 jerseys', 'Mercedes AMG Petronas F1 Jerseys | ' + store.brandName, 'Mercedes AMG Petronas Formula 1 team jerseys in ' + list(c.items.map(p => (p.colour || '').toLowerCase())) + ', ' + priceText(c.items) + '. Order on WhatsApp.', list(names) + ' team jerseys in ' + list(c.items.map(p => (p.colour || '').toLowerCase())) + ', ' + priceText(c.items) + ' each.']
  }[c.name] || [c.label + ' jerseys', c.label + ' Jerseys | ' + store.brandName, c.label + ' jerseys ' + priceText(c.items) + '. Order on WhatsApp.', count(c.items.length) + ', ' + priceText(c.items) + '.'];
  listingPage({ slug: c.slug, h1: copy[0], title: copy[1], description: copy[2], intro: esc(copy[3]), items: c.items, trail: [['Home', ''], [copy[0], c.slug + '/']], banner: c.banner, sport: c.name });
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
    '<div class="buy"><p class="buy-team">' + esc([p.team === cat.label ? '' : p.team, p.kit && (cat.name === 'Cricket' ? p.kit : p.kit + ' kit'), p.season && 'Season ' + p.season].filter(Boolean).join(', ')) + '</p><h1>' + esc(p.name).replace(/(\S+ - \S+)$/, '<span class="nb">$1</span>') + '</h1><p class="buy-price">' + priceHTML(p) + '</p><div class="version-row">' + (p.version ? '<span class="version-tag">' + esc(p.version) + '</span>' : '') + '<button type="button" class="link" data-versions>Player vs Fan Version</button></div>' +
    orderForm(p, store, 'o') + '<script type="application/json" id="product">' + JSON.stringify({ product: { id: p.id, name: p.name, season: p.season || '', version: p.version || '', price: p.price, url: p.url }, store: { whatsappNumber: store.whatsappNumber, maxQuantity: store.maxQuantity } }).replace(/</g, '\\u003c') + '<\/script>' +
    '<dl class="terms"><div><dt>Payment</dt><dd>' + policy('payment', 'Nothing is charged on this website.') + '</dd></div><div><dt>Delivery</dt><dd>' + policy('delivery', 'Ask us for the time and charge to your PIN code.') + '</dd></div><div><dt>Returns</dt><dd>' + policy('returns', 'Check the terms with us before you confirm.') + '</dd></div></dl>' +
    (siblings.length ? '<div class="others"><p>More from ' + esc(p.team) + '</p><div>' + siblings.map(x => '<a href="' + root + x.path + '">' + img(root, x, { sizes: '72px', alt: '' }) + '<span>' + esc(x.name) + '<small>' + money(x.price) + '</small></span></a>').join('') + '</div></div>' : '') + '</div></div>' +
    '<section class="facts" aria-label="Details"><div><h2>The jersey</h2>' + (p.look ? '<p>' + esc(p.look) + '</p>' : '') + (p.description ? '<p>' + esc(p.description) + '</p>' : '') + '<dl>' + facts.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + esc(v) + '</dd></div>').join('') + (p.material ? '<div><dt>Material</dt><dd>' + esc(p.material) + '</dd></div>' : '') + '</dl></div>' +
    '<div><h2>The fit</h2><p>' + (p.version === 'Player Version' ? 'Player Version jerseys generally have a slimmer, athletic fit. If you like a more relaxed fit, consider sizing up.' : 'Measure a shirt that fits you well and we’ll tell you which size to pick.') + '</p><p>Fit varies by manufacturer, season and model.</p><button type="button" class="link" data-size-guide>Find your size</button></div>' +
    '<div><h2>Your order</h2><p>WhatsApp opens with your jersey, version, size, quantity and price typed out.</p><p>Your order is confirmed only after you send the message and we reply.</p><a class="link question" target="_blank" rel="noopener" href="' + esc(waLink(store.whatsappNumber, questionMessage(p))) + '">Ask a question about this jersey</a></div></section>' +
    (related.length ? '<section class="block related"><h2 class="big">' + (siblings.length ? 'More jerseys' : 'You might also like') + '</h2><div class="grid four">' + related.map(x => card(root, x, { heading: 'h3', sizes: '(min-width:900px) 25vw, 50vw' })).join('') + '</div></section>' : '') +
    (p.soldOut ? '' : '<div class="sticky" data-sticky inert><div><strong>' + money(p.price) + '</strong><span data-sticky-size>Select a size</span></div><button type="button" class="btn btn-gold" data-sticky-order>Order now</button></div>') +
    '<dialog id="zoom" class="zoom" aria-label="' + esc(p.name) + ' photo">' + closeBtn('Close photo') + '<div class="zoom-scroll" tabindex="0"><img alt="' + esc(p.name) + ' jersey, enlarged"></div></dialog>';
  const offer = { '@type': 'Offer', url: p.url, price: String(p.price), priceCurrency: store.currency, itemCondition: undefined, seller: { '@id': site + '#store', '@type': 'Organization', name: store.brandName } };
  if (p.soldOut) offer.availability = 'https://schema.org/OutOfStock'; // stock is otherwise unknown, so nothing is claimed
  const desc = p.name + ' jersey, ' + (p.version ? p.version + ', ' : '') + money(p.price) + '. ' + (p.look ? p.look.split('. ')[0].replace(/\.$/, '') + '. ' : '') + 'Sizes ' + sizeRange + '. Order on WhatsApp.';
  add(p.path, shell({ path: p.path, type: 'product', title: p.name + ' Jersey' + (p.version ? ', ' + p.version : '') + ' | ' + store.brandName, description: desc, main, image: p.photos[0] ? p.photos[0].base + '-share.jpg' : undefined, section: cat.slug + '/',
    jsonld: [{ '@type': 'Product', name: p.name + ' jersey', sku: 'R99-' + p.id, image: p.photos.map(x => site + x.base + '-' + x.widths.at(-1) + '.webp'), description: desc, category: p.category + ' jerseys', color: p.colour || undefined, size: store.sizes, url: p.url, offers: offer }, crumbLD(trail)] }));
}

/* Help and 404 ---------------------------------------------------------- */
{
  const faq = [
    ['ordering', 'Ordering', [
      ['How do I order?', 'Open a jersey, pick your size and quantity, then press Order now. WhatsApp opens with your order typed out. Send the message and we reply there.'],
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
  const main = '<div class="list-top"><div class="list-title">' + crumbs('../', [['Home', ''], ['Help', 'help/']]) + '<h1 class="big">Help</h1><p>Ordering, sizes, delivery and what Player Version means.</p></div></div><div class="help"><nav class="chips strip" aria-label="Help topics">' + [...faq.map(([id, h]) => [id, h]), ['versions-explained', 'Player vs Fan Version'], ['privacy', 'Privacy'], ['about', 'About']].map(([id, h]) => '<a class="chip" href="#' + id + '">' + h + '</a>').join('') + '</nav>' + faq.map(([id, h, qs]) => '<section id="' + id + '"><h2>' + h + '</h2><div>' + qs.map(([q, a]) => '<h3>' + esc(q) + '</h3><p>' + esc(a) + '</p>').join('') + (id === 'sizing' ? '<button type="button" class="btn btn-line" data-size-guide>Open the size guide</button>' : '') + '</div></section>').join('') +
    '<section id="versions-explained"><h2>Player vs Fan Version</h2><div class="wide">' + comparison('h3') + '</div></section>' +
    '<section id="privacy"><h2>Privacy</h2><div><p>This website has no accounts, analytics or advertising trackers. It keeps the list you were browsing in your browser until you close the tab, so you can go back to it.</p><p>If you add your name or PIN code to an order, they go only into the WhatsApp message you choose to send. The website doesn’t store them. WhatsApp and Instagram handle your messages under their own privacy policies.</p><p>The site is hosted on GitHub Pages, which logs visitors’ IP addresses for security.</p></div></section>' +
    '<section id="about"><h2>About</h2><div><p>' + esc(store.brandName) + ' specialises in Player Version jerseys: football clubs, India cricket and Formula 1. Every order is a conversation with the store on WhatsApp.</p><p><a href="' + esc(generalChat) + '" target="_blank" rel="noopener">WhatsApp ' + esc(store.whatsappDisplay) + '</a><br><a href="' + esc(store.instagramUrl) + '" target="_blank" rel="noopener">Instagram ' + esc(store.instagramHandle) + '</a></p></div></section></div>';
  add('help/', shell({ path: 'help/', title: 'Ordering, Sizes and Delivery Help | ' + store.brandName, description: 'How to order a jersey from ' + store.brandName + ' on WhatsApp, how to choose your size, and how to ask about delivery and returns.', main, jsonld: [{ '@type': 'FAQPage', mainEntity: faq.flatMap(([, , qs]) => qs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }))) }, crumbLD([['Home', ''], ['Help', 'help/']])] }));
  add('404.html', shell({ path: '404.html', root: new URL(site).pathname, noindex: true, title: 'Page not found | ' + store.brandName, description: 'This page doesn’t exist.', main: '<div class="lost"><h1 class="big">That page isn’t here</h1><p>The jersey may have moved. Search for your team or see everything we list.</p><div class="ctas"><a class="btn" href="' + new URL(site).pathname + 'jerseys/">Shop jerseys</a><a class="btn btn-line" role="button" data-open="search" href="' + new URL(site).pathname + 'jerseys/">Search</a></div></div>' }), false);
}

/* Search index, sitemap, robots ------------------------------------------ */
const write = (f, s) => { fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true }); fs.writeFileSync(path.join(OUT, f), s); };
write('assets/catalog.json', JSON.stringify({
  store: { whatsappNumber: store.whatsappNumber, whatsappDisplay: store.whatsappDisplay, sizes: store.sizes, maxQuantity: store.maxQuantity },
  products: products.map(p => ({ id: p.id, name: p.name, team: p.team, category: p.category, season: p.season || '', version: p.version || '', price: p.price, compareAtPrice: onSale(p) ? p.compareAtPrice : undefined, path: p.path, url: p.url, soldOut: p.soldOut || undefined, soldOutSizes: p.soldOutSizes, terms: terms(p), photo: p.photos[0] && { base: (p.photos[0].cut || p.photos[0]).base, widths: (p.photos[0].cut || p.photos[0]).widths, bleed: p.photos[0].cut?.bleed } }))
}));
write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' + pages.filter(p => p.indexed).map(({ file }) => { const p = products.find(x => x.path === file); return '  <url><loc>' + site + file + '</loc>' + (p ? p.photos.map(x => '<image:image><image:loc>' + site + x.base + '-' + x.widths.at(-1) + '.webp</image:loc></image:image>').join('') : '') + '</url>'; }).join('\n') + '\n</urlset>\n');
write('robots.txt', 'User-agent: *\nAllow: /\n\nSitemap: ' + site + 'sitemap.xml\n');

// Remove pages for products that no longer exist.
const jerseyDir = path.join(OUT, 'jerseys');
for (const d of fs.readdirSync(jerseyDir, { withFileTypes: true })) if (d.isDirectory() && !slugs.has(d.name)) fs.rmSync(path.join(jerseyDir, d.name), { recursive: true });
console.log('Built ' + pages.length + ' pages for ' + products.length + ' jerseys.');
