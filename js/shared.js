// Used by both the page builder (tools/build.mjs) and the browser, so an order form looks and behaves the same everywhere.
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = amount => '₹' + Number(amount).toLocaleString('en-IN');
export const initials = name => name.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();

/* WhatsApp ------------------------------------------------------------- */
export const waLink = (number, text) => 'https://wa.me/' + number + (text ? '?text=' + encodeURIComponent(text) : '');

export function orderMessage({ product, size, quantity = 1, name = '', pincode = '' }) {
  const total = quantity > 1
    ? money(product.price * quantity) + ' (' + money(product.price) + ' × ' + quantity + ')'
    : money(product.price);
  return [
    "Hi! I'm interested in ordering:",
    '',
    'Product: ' + product.name,
    ...(product.season ? ['Season: ' + product.season] : []),
    ...(product.version ? ['Version: ' + product.version] : []),
    'Size: ' + size,
    'Quantity: ' + quantity,
    'Price: ' + total,
    'Product Link: ' + product.url,
    ...(name ? ['Name: ' + name] : []),
    ...(pincode ? ['Delivery PIN code: ' + pincode] : []),
    '',
    'Please confirm availability and ordering details.'
  ].join('\n');
}
export const restockMessage = p => 'Hi! Is this jersey coming back in stock?\n\nProduct: ' + p.name + '\nProduct Link: ' + p.url;
export const requestMessage = (wanted = '', sport) => [ // a jersey the site doesn't list; `sport` is only passed by the listing pages, which also ask for season and size
  "Hi! I'm looking for a jersey I can't find on your website:",
  '',
  ...(sport ? ['Sport: ' + sport] : []),
  'Team or player: ' + wanted,
  ...(sport !== undefined ? ['Season: ', 'Size: '] : [])
].join('\n');
export const requestLabel = wanted => wanted ? 'Request “' + (wanted.length > 32 ? wanted.slice(0, 31).trim() + '…' : wanted) + '” on WhatsApp' : 'Request a jersey on WhatsApp';
export const questionMessage = p => 'Hi! I have a question about this jersey:\n\nProduct: ' + p.name + '\nProduct Link: ' + p.url;

/* Order form ------------------------------------------------------------ */
export function orderForm(p, store, prefix) {
  if (p.soldOut) {
    return '<div class="order"><p class="sold-note">Sold out right now.</p><a class="btn btn-full" target="_blank" rel="noopener" href="' +
      esc(waLink(store.whatsappNumber, restockMessage(p))) + '">Ask about a restock</a></div>';
  }
  const sizes = store.sizes.map(s => {
    const out = (p.soldOutSizes || []).includes(s);
    return '<label class="size' + (out ? ' is-out' : '') + '"><input type="radio" name="size" value="' + esc(s) + '"' + (out ? ' disabled' : '') +
      '><span>' + esc(s) + (out ? '<span class="sr"> sold out</span>' : '') + '</span></label>';
  }).join('');
  const id = n => prefix + '-' + n;
  return '<form class="order" data-order="' + p.id + '" novalidate>' +
    '<fieldset class="sizes" aria-describedby="' + (p.version === 'Player Version' ? id('fit') + ' ' : '') + id('size-error') + '"><legend>Select a size</legend><div class="size-row">' + sizes + '</div></fieldset>' +
    '<button type="button" class="link size-guide-open" data-size-guide>Size guide</button>' +
    (p.version === 'Player Version' ? '<p class="fit-note" id="' + id('fit') + '">Slimmer, athletic fit. Size up for a relaxed fit.</p>' : '') +
    '<p class="error" id="' + id('size-error') + '" data-error="size" role="alert"></p>' +
    '<div class="buy-row"><label class="sr" for="' + id('qty') + '">Quantity</label><div class="qty">' +
    '<button type="button" data-step="-1" aria-label="Remove one">−</button>' +
    '<input id="' + id('qty') + '" name="quantity" type="number" inputmode="numeric" min="1" max="' + store.maxQuantity + '" value="1" aria-describedby="' + id('qty-error') + '">' +
    '<button type="button" data-step="1" aria-label="Add one">+</button></div>' +
    '<a class="btn" data-order-now target="_blank" rel="noopener" href="' + esc(waLink(store.whatsappNumber, questionMessage(p))) + '">Order now on WhatsApp</a></div>' +
    '<p class="error" id="' + id('qty-error') + '" data-error="quantity" role="alert"></p><output class="total" data-total></output>' +
    '<p class="fine">Opens WhatsApp with your order filled in. We confirm availability and delivery there.</p>' +
    '<details class="extra"><summary>Add your name and PIN code <span>(optional)</span></summary><div class="extra-fields">' +
    '<div><label for="' + id('name') + '">Name</label><input id="' + id('name') + '" name="name" autocomplete="name" maxlength="60"></div>' +
    '<div><label for="' + id('pin') + '">Delivery PIN code</label><input id="' + id('pin') + '" name="pincode" inputmode="numeric" autocomplete="postal-code" maxlength="6" aria-describedby="' + id('pin-error') + '">' +
    '<p class="error" id="' + id('pin-error') + '" data-error="pincode" role="alert"></p></div></div></details>' +
    '<div class="sent" data-sent hidden tabindex="-1"><p><strong>Send the message in WhatsApp to place your enquiry.</strong> Your order is confirmed only when we reply.</p>' +
    '<p>WhatsApp didn’t open? <a data-sent-link target="_blank" rel="noopener" href="' + esc(waLink(store.whatsappNumber, questionMessage(p))) + '">Try again</a> or <button type="button" class="link" data-copy>copy the message</button> and send it to ' + esc(store.whatsappDisplay) + '.</p></div>' +
    '</form>';
}

/* Search ---------------------------------------------------------------- */
export const normalise = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const FILLER = new Set(['jersey', 'jerseys', 'shirt', 'shirts', 'kit', 'kits', 'the', 'tshirt']);

function closeEnough(a, b) { // one typo, or two swapped letters
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
// items: [{ terms }], where terms is already normalised. Returns the matching items.
export function searchItems(items, query) {
  let words = normalise(query).split(' ').filter(Boolean);
  const useful = words.filter(w => !FILLER.has(w));
  if (useful.length) words = useful;
  if (!words.length) return items;
  const match = same => items.filter(it => { const t = it.terms.split(' '); return words.every(w => t.some(x => same(w, x))); });
  const exact = match((w, x) => x.startsWith(w));
  return exact.length ? exact : match((w, x) => x.startsWith(w) || closeEnough(w, x));
}
