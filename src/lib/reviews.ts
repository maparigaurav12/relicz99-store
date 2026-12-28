import { createHash } from 'node:crypto';
import { HttpError, readJSON } from '@/lib/http';
import type { AppSettings } from '@/lib/config';
import type { AuthUser } from '@/lib/auth';
import { ExeqraError, type ExeqraDb } from '@/lib/exeqra-records';
import { ensureUser } from '@/lib/profile';
import { ordersOf, statusOf } from '@/lib/orders';

const MAX_PHOTOS = 5;

function readReview(
  body: Record<string, unknown>,
  { mediaHosts }: { mediaHosts: string[] },
) {
  const errors: Record<string, string> = {};
  const out: Record<string, unknown> = {};
  const score = (key: string, label: string, required?: boolean) => {
    const v = body[key];
    if (v === undefined || v === null) {
      if (required) errors[key] = 'Choose a rating from 1 to 5.';
    } else if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > 5) {
      errors[key] = label + ' must be from 1 to 5.';
    } else out[key] = v;
  };
  const words = (key: string, max: number, label: string) => {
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
  if (!out.product_id && !out.product_slug) {
    errors.product_id ??= 'Say which jersey this is about.';
  }
  if (body.display_consent !== undefined && typeof body.display_consent !== 'boolean') {
    errors.display_consent = 'Must be true or false.';
  }
  out.display_consent = body.display_consent === true;
  const media = body.media ?? [];
  const allowed = (v: string) => {
    try {
      const u = new URL(v);
      return u.protocol === 'https:' && !u.username && mediaHosts.includes(u.host.toLowerCase());
    } catch {
      return false;
    }
  };
  if (
    !Array.isArray(media) ||
    media.length > MAX_PHOTOS ||
    !media.every((v) => typeof v === 'string' && v.length <= 1000 && allowed(v))
  ) {
    errors.media = mediaHosts.length
      ? 'Add up to ' + MAX_PHOTOS + ' photos from our own upload address.'
      : 'Photos can’t be added yet.';
  }
  out.media = media;
  if (Object.keys(errors).length) {
    throw new HttpError(400, 'check_fields', 'Check the marked fields.', errors);
  }
  return out as {
    rating: number;
    fit_rating?: number;
    quality_rating?: number;
    review_title?: string;
    review_text?: string;
    purchased_size?: string;
    product_id?: string;
    product_slug?: string;
    variant_id?: string;
    display_consent: boolean;
    media: string[];
  };
}

const publicName = (full: string | undefined) => {
  const [first, ...rest] = (full || '').split(/\s+/).filter(Boolean);
  return first ? first + (rest.length ? ' ' + [...rest.at(-1)!][0].toUpperCase() + '.' : '') : undefined;
};

const reviewIdFor = (uid: string, productId: unknown) =>
  'rev_' +
  createHash('sha256')
    .update(JSON.stringify([uid, productId]))
    .digest('hex')
    .slice(0, 32);

async function productOf(db: ExeqraDb, product_id?: string, product_slug?: string) {
  if (!product_id && !product_slug) {
    throw new HttpError(400, 'check_fields', 'Check the marked fields.', {
      product_id: 'Say which jersey this is about.',
    });
  }
  const products = await db.list('products', product_id ? { product_id } : { slug: product_slug! });
  if (!products) throw new HttpError(503, 'not_open', 'Reviews aren’t open yet.');
  const product = products[0]?.data;
  if (!product?.product_id) throw new HttpError(404, 'no_product', 'We couldn’t find that jersey.');
  return product;
}

async function deliveredPurchase(
  db: ExeqraDb,
  auth: AuthUser,
  productId: unknown,
  preferredSize?: string,
) {
  const bought = (await ordersOf(db, auth.uid, auth))
    .filter((o) => statusOf(o) === 'DELIVERED')
    .flatMap((o) =>
      o.items
        .filter((i) => i.product_id === productId)
        .map((item) => ({ order: o, item })),
    );
  return bought.find((b) => b.item.size === preferredSize) || bought[0];
}

async function alreadyReviewed(db: ExeqraDb, uid: string, productId: unknown) {
  const review_id = reviewIdFor(uid, productId);
  const rows = await db.list('reviews', { review_id });
  return Boolean(rows?.some((r) => r.data.review_id === review_id || r.data.customer_id === uid));
}

export async function eligibility({
  db,
  auth,
  request,
}: {
  db: ExeqraDb;
  auth: AuthUser;
  request: Request;
  settings: AppSettings;
}) {
  const url = new URL(request.url);
  const product_id = url.searchParams.get('product_id')?.trim() || undefined;
  const product_slug = url.searchParams.get('product_slug')?.trim() || undefined;
  const product = await productOf(db, product_id, product_slug);
  const match = await deliveredPurchase(db, auth, product.product_id);
  const reviewed = await alreadyReviewed(db, auth.uid, product.product_id);
  return {
    status: 200,
    body: {
      can_review: Boolean(match) && !reviewed,
      purchased: Boolean(match),
      already_reviewed: reviewed,
      purchased_size: match?.item.size ? String(match.item.size) : undefined,
    },
  };
}

export async function submit({
  db,
  auth,
  request,
  settings,
}: {
  db: ExeqraDb;
  auth: AuthUser;
  request: Request;
  settings: AppSettings;
}) {
  const { media, product_id, product_slug, variant_id, ...review } = readReview(
    await readJSON(request),
    settings.reviews,
  );
  const user = await ensureUser(db, auth);
  const product = await productOf(db, product_id, product_slug);

  const variants = (await db.list('variants', { product_id: String(product.product_id) })) || [];
  if (variant_id && !variants.some((v) => v.data.variant_id === variant_id)) {
    throw new HttpError(400, 'check_fields', 'Check the marked fields.', {
      variant_id: 'That size doesn’t belong to this jersey.',
    });
  }

  const match = await deliveredPurchase(db, auth, product.product_id, review.purchased_size);
  if (!match) {
    throw new HttpError(
      403,
      'not_purchased',
      'Only customers who received this jersey can write a review.',
    );
  }
  if (match.item.size) review.purchased_size = String(match.item.size);

  const variant =
    match.item.variant_id ||
    variants.find((v) => v.data.size === review.purchased_size)?.data.variant_id ||
    variant_id;

  const review_id = reviewIdFor(auth.uid, product.product_id);
  const data: Record<string, unknown> = {
    ...review,
    review_id,
    product_id: product.product_id,
    variant_id: variant,
    customer_id: auth.uid,
    order_id: match.order.data.order_id || match.order.id,
    order_item_id: match.item.order_item_id,
    reviewer_name: publicName(typeof user.data.full_name === 'string' ? user.data.full_name : undefined),
    verified_purchase: true,
    review_status: 'PENDING',
    source: settings.reviews.source || undefined,
  };
  try {
    await db.create('reviews', data);
  } catch (e) {
    if (e instanceof ExeqraError && e.status === 409) {
      throw new HttpError(
        409,
        'already_reviewed',
        'You’ve already reviewed this jersey. Message us on WhatsApp to change it.',
      );
    }
    if (e instanceof ExeqraError && e.status === 404) {
      throw new HttpError(503, 'not_open', 'Reviews aren’t open yet.');
    }
    throw e;
  }
  const saved = await Promise.allSettled(
    media.map((media_url, i) =>
      db.create('reviewMedia', {
        media_id: review_id + '_' + (i + 1),
        review_id,
        product_id: product.product_id,
        media_url,
        media_type: 'IMAGE',
        display_order: i + 1,
        moderation_status: 'PENDING',
      }),
    ),
  );
  return {
    status: 201,
    body: {
      review: {
        review_id,
        review_status: 'PENDING',
        verified_purchase: data.verified_purchase,
        media_saved: saved.filter((r) => r.status === 'fulfilled').length,
      },
    },
  };
}