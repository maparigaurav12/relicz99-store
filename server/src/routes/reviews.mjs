import { createHash } from 'node:crypto';
import { HttpError, readJSON } from '../http.mjs';
import { ensureUser } from './profile.mjs';
import { ordersOf, statusOf } from './orders.mjs';

const MAX_PHOTOS = 5;
function readReview(body, { mediaHosts }) {
  const errors = {}, out = {};
  const score = (key, label, required) => {
    const v = body[key];
    if (v === undefined || v === null) { if (required) errors[key] = 'Choose a rating from 1 to 5.'; } else if (!Number.isInteger(v) || v < 1 || v > 5) errors[key] = label + ' must be from 1 to 5.';
    else out[key] = v;
  };
  const words = (key, max, label) => {
    const v = body[key];
    if (v === undefined || v === null) return;
    if (typeof v !== 'string') errors[key] = 'Enter ' + label + ' as text.';
    else if (v.trim().length > max) errors[key] = 'Keep ' + label + ' under ' + max + ' characters.';
    else if (v.trim()) out[key] = v.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, ' ').trim();
  };
  score('rating', 'Rating', true);
  score('fit_rating', 'Fit');
  score('quality_rating', 'Quality');
  words('review_title', 120, 'the title');
  words('review_text', 3000, 'the review');
  words('purchased_size', 12, 'the size');
  words('product_id', 100, 'the product');
  words('product_slug', 100, 'the product');
  words('variant_id', 100, 'the variant');
  if (!out.product_id && !out.product_slug) errors.product_id ??= 'Say which jersey this is about.';
  if (body.display_consent !== undefined && typeof body.display_consent !== 'boolean') errors.display_consent = 'Must be true or false.';
  out.display_consent = body.display_consent === true;
  const media = body.media ?? [];
  const allowed = v => { try { const u = new URL(v); return u.protocol === 'https:' && !u.username && mediaHosts.includes(u.host.toLowerCase()); } catch { return false; } };
  if (!Array.isArray(media) || media.length > MAX_PHOTOS || !media.every(v => typeof v === 'string' && v.length <= 1000 && allowed(v))) errors.media = mediaHosts.length ? 'Add up to ' + MAX_PHOTOS + ' photos from our own upload address.' : 'Photos can’t be added yet.';
  out.media = media;
  if (Object.keys(errors).length) throw new HttpError(400, 'check_fields', 'Check the marked fields.', errors);
  return out;
}
const publicName = full => { const [first, ...rest] = (full || '').split(/\s+/).filter(Boolean); return first ? first + (rest.length ? ' ' + [...rest.at(-1)][0].toUpperCase() + '.' : '') : undefined; };

export async function submit({ db, auth, request, settings }) {
  const { media, product_id, product_slug, variant_id, ...review } = readReview(await readJSON(request), settings.reviews);
  const user = await ensureUser(db, auth);

  const products = await db.list('products', product_id ? { product_id } : { slug: product_slug });
  if (!products) throw new HttpError(503, 'not_open', 'Reviews aren’t open yet.');
  const product = products[0]?.data;
  if (!product?.product_id) throw new HttpError(404, 'no_product', 'We couldn’t find that jersey.');

  // Verified means our own records show this shopper got this jersey. Nothing the browser says counts.
  const bought = (await ordersOf(db, auth.uid, auth)).filter(o => statusOf(o) === 'DELIVERED').flatMap(o => o.items.filter(i => i.product_id === product.product_id).map(item => ({ order: o, item })));
  const match = bought.find(b => b.item.size === review.purchased_size) || bought[0];
  if (match?.item.size) review.purchased_size = String(match.item.size);

  const variants = await db.list('variants', { product_id: product.product_id }) || [];
  if (variant_id && !variants.some(v => v.data.variant_id === variant_id)) throw new HttpError(400, 'check_fields', 'Check the marked fields.', { variant_id: 'That size doesn’t belong to this jersey.' });
  const variant = match?.item.variant_id || variants.find(v => v.data.size === review.purchased_size)?.data.variant_id || variant_id;

  // One review for each shopper and jersey. The id is worked out from both, so pressing Send twice can't make two.
  const review_id = 'rev_' + createHash('sha256').update(JSON.stringify([auth.uid, product.product_id])).digest('hex').slice(0, 32);
  const data = {
    ...review,
    review_id,
    product_id: product.product_id,
    variant_id: variant,
    customer_id: auth.uid,
    order_id: match && (match.order.data.order_id || match.order.id),
    order_item_id: match?.item.order_item_id,
    reviewer_name: publicName(user.data.full_name),
    verified_purchase: Boolean(match),
    review_status: 'PENDING',
    source: settings.reviews.source || undefined
  };
  try { await db.create('reviews', data); } catch (e) {
    if (e.status === 409) throw new HttpError(409, 'already_reviewed', 'You’ve already reviewed this jersey. Message us on WhatsApp to change it.');
    if (e.status === 404) throw new HttpError(503, 'not_open', 'Reviews aren’t open yet.');
    throw e;
  }
  const saved = await Promise.allSettled(media.map((media_url, i) => db.create('reviewMedia', { media_id: review_id + '_' + (i + 1), review_id, product_id: product.product_id, media_url, media_type: 'IMAGE', display_order: i + 1, moderation_status: 'PENDING' })));
  return { status: 201, body: { review: { review_id, review_status: 'PENDING', verified_purchase: data.verified_purchase, media_saved: saved.filter(r => r.status === 'fulfilled').length } } };
}
