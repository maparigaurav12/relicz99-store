import { discountFor, eligibleIds, normaliseCode } from '@/lib/coupons';
import { round, text } from '@/lib/admin-common';

export type PricedLine = {
  product_id: string;
  variant_id?: string;
  product_name: string;
  sku?: string;
  size?: string;
  color?: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  order_item_id?: string;
  excluded?: boolean;
};

export type LineRequest = {
  product_id?: unknown;
  variant_id?: unknown;
  size?: unknown;
  quantity?: unknown;
  order_item_id?: unknown;
  excluded?: unknown;
  removed?: unknown;
};

export function defaultShippingAmount(override?: unknown): number {
  if (override === undefined || override === null || override === '') return 0;
  const n = Number(override);
  if (!Number.isFinite(n) || n < 0) return 0;
  return round(n);
}

export function variantUnitPrice(
  product: Record<string, unknown> | null | undefined,
  variant: Record<string, unknown> | null | undefined,
): number {
  const vp = Number(variant?.selling_price);
  if (Number.isFinite(vp) && vp >= 0) return round(vp);
  const pp = Number(product?.selling_price);
  return Number.isFinite(pp) && pp >= 0 ? round(pp) : 0;
}

export function findVariant(
  variants: Record<string, unknown>[],
  productId: string,
  variantId?: string,
  size?: string,
): Record<string, unknown> | null {
  const pid = text(productId).toUpperCase();
  const pool = variants.filter(
    (v) =>
      text(v.product_id).toUpperCase() === pid ||
      text((v.product_id as { product_id?: unknown })?.product_id).toUpperCase() === pid,
  );
  if (variantId) {
    const vid = text(variantId).toUpperCase();
    const hit = pool.find((v) => text(v.variant_id).toUpperCase() === vid);
    if (hit) return hit;
  }
  if (size) {
    const sz = text(size).toUpperCase();
    const hit = pool.find((v) => text(v.size).toUpperCase() === sz && v.is_active !== false);
    if (hit) return hit;
  }
  return null;
}

export function discountRejectReason(
  coupon: Record<string, unknown> | null | undefined,
  subtotal: number,
  now: number,
  items: { product_id?: unknown; line_total?: unknown }[],
): string | null {
  if (!coupon) return 'Coupon not found.';
  if (coupon.is_active === false) return 'Coupon is inactive.';
  const limit = Number(coupon.usage_limit) || 0;
  if (limit > 0 && Number(coupon.used_count) >= limit) return 'Coupon usage limit reached.';
  const moment = (v: unknown, end?: boolean) => {
    const s = text(v);
    return s
      ? Date.parse(
          /^\d{4}-\d\d-\d\d$/.test(s)
            ? s + (end ? 'T23:59:59+05:30' : 'T00:00:00+05:30')
            : s,
        )
      : NaN;
  };
  const starts = moment(coupon.starts_at);
  const ends = moment(coupon.ends_at, true);
  if (!Number.isNaN(starts) && now < starts) return 'Coupon is not active yet.';
  if (!Number.isNaN(ends) && now > ends) return 'Coupon has expired.';
  const min = Number(coupon.min_order_amount) || 0;
  if (!(subtotal > 0)) return 'Order subtotal must be greater than zero.';
  if (subtotal < min) return 'Order is below the coupon minimum (' + min + ').';
  const only = eligibleIds(coupon);
  if (only.length) {
    const eligible = round(
      items
        .filter((i) => only.includes(text(i.product_id).toUpperCase()))
        .reduce((s, i) => s + (Number(i.line_total) || 0), 0),
    );
    if (!(eligible > 0)) return 'No eligible jerseys in this order for this coupon.';
  }
  const value = Number(coupon.discount_value) || 0;
  if (!(value > 0)) return 'Coupon discount is not configured.';
  if (discountFor(coupon, subtotal, now, items) === null) return 'Coupon does not apply to this order.';
  return null;
}

export function priceOrderLines(
  rawLines: LineRequest[],
  products: Record<string, unknown>[],
  variants: Record<string, unknown>[],
): { items: PricedLine[]; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const byProduct = new Map(
    products.map((p) => [text(p.product_id).toUpperCase(), p]),
  );
  const items: PricedLine[] = [];
  rawLines.forEach((raw, i) => {
    const key = 'items[' + i + ']';
    const product_id = text(raw.product_id, 64);
    if (!product_id) {
      errors[key] = 'Choose a product.';
      return;
    }
    const product = byProduct.get(product_id.toUpperCase());
    if (!product) {
      errors[key] = 'Unknown product ' + product_id + '.';
      return;
    }
    const qty = Number(raw.quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      errors[key] = 'Quantity must be at least 1.';
      return;
    }
    const variant = findVariant(
      variants,
      product_id,
      text(raw.variant_id) || undefined,
      text(raw.size) || undefined,
    );
    const unit_price = variantUnitPrice(product, variant);
    const excluded = raw.excluded === true || raw.removed === true;
    items.push({
      order_item_id: text(raw.order_item_id) || undefined,
      product_id,
      variant_id: text(variant?.variant_id) || text(raw.variant_id) || undefined,
      product_name: text(product.product_name) || product_id,
      sku: text(variant?.sku) || text(product.sku),
      size: text(variant?.size) || text(raw.size),
      color: text(variant?.color),
      quantity: qty,
      unit_price,
      line_total: excluded ? 0 : round(unit_price * qty),
      excluded,
    });
  });
  return { items, errors };
}

export function orderTotals(
  items: PricedLine[],
  coupon: Record<string, unknown> | null | undefined,
  now: number,
  shippingOverride?: unknown,
) {
  const active = items.filter((i) => !i.excluded);
  const subtotal = round(active.reduce((s, i) => s + i.line_total, 0));
  const discount_amount = coupon ? discountFor(coupon, subtotal, now, active) || 0 : 0;
  const shipping_amount = defaultShippingAmount(shippingOverride);
  const total_amount = round(subtotal - discount_amount + shipping_amount);
  return { subtotal, discount_amount, shipping_amount, total_amount, item_count: active.reduce((s, i) => s + i.quantity, 0) };
}

export function matchCoupon(
  coupons: Record<string, unknown>[],
  couponId?: string,
  code?: string,
): Record<string, unknown> | null {
  const id = text(couponId);
  const c = normaliseCode(code);
  return (
    coupons.find(
      (x) =>
        (id && text(x.coupon_id) === id) || (c && normaliseCode(x.code) === c),
    ) || null
  );
}