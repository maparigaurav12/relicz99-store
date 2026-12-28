'use client';

import { currentAuthUser } from '@/lib/auth-client';
import { priceOf } from '@/lib/format';
import { loadList, save } from '@/lib/storage';
import type { CatalogProduct } from '@/lib/types/product';

export type EnquiryLine = {
  product: CatalogProduct;
  size: string;
  quantity: number;
};

const productIdOf = (p: CatalogProduct) =>
  String(p.productId || 'R99-P' + String(p.id).padStart(3, '0')).toUpperCase();

function rememberEnquiry(lines: EnquiryLine[], extra: Record<string, unknown> = {}) {
  const prev = loadList('enquiries');
  save('enquiries', [
    ...prev,
    {
      at: Date.now(),
      items: lines.map(({ product, size, quantity }) => ({ id: product.id, size, quantity })),
      ...extra,
    },
  ]);
}

async function authHeaders(): Promise<Record<string, string>> {
  try {
    const user = await currentAuthUser();
    if (!user) return {};
    return { Authorization: 'Bearer ' + (await user.getIdToken()) };
  } catch {
    return {};
  }
}

export async function recordWhatsAppEnquiry({
  lines,
  whatsappMessage,
  notes = '',
  sourceUrl = '',
  customerName = '',
  pincode = '',
  couponCodes = [],
}: {
  lines: EnquiryLine[];
  whatsappMessage: string;
  notes?: string;
  sourceUrl?: string;
  customerName?: string;
  pincode?: string;
  couponCodes?: string[];
}) {
  const live = lines.filter((l) => l.product && l.quantity > 0);
  if (!live.length) return;
  rememberEnquiry(live);
  const items = live.map(({ product, size, quantity }) => {
    const variant = size ? product.variantsBySize?.[size] : undefined;
    return {
      product_id: productIdOf(product),
      product_name: product.name,
      quantity,
      unit_price: priceOf(product, size),
      ...(size && { size }),
      ...(variant?.variantId && { variant_id: variant.variantId }),
      ...(variant?.sku || product.sku ? { sku: variant?.sku || product.sku } : {}),
      ...((variant?.color || product.colour) && { color: variant?.color || product.colour }),
    };
  });
  const coupon = couponCodes.map((c) => c.trim()).filter(Boolean);
  try {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      ...(await authHeaders()),
    };
    const res = await fetch('/api/whatsapp-enquiry', {
      method: 'POST',
      credentials: 'omit',
      keepalive: true,
      headers,
      body: JSON.stringify({
        currency: 'INR',
        items,
        whatsapp_message: whatsappMessage,
        notes: [notes, coupon.length ? 'Coupon: ' + coupon.join(', ') : ''].filter(Boolean).join('\n'),
        source_url: sourceUrl || (typeof location !== 'undefined' ? location.href : ''),
        ...(customerName && { customer_name: customerName }),
        ...(pincode && { pincode }),
        ...(coupon.length === 1 && { coupon_code: coupon[0] }),
        ...(coupon.length > 1 && { coupon_codes: coupon }),
      }),
    });
    const data = (await res.json().catch(() => null)) as { order_id?: string; order_number?: string } | null;
    if (res.ok && data?.order_id) {
      const prev = loadList('enquiries');
      const last = prev.at(-1);
      if (last && typeof last === 'object') {
        save('enquiries', [...prev.slice(0, -1), { ...(last as object), order_id: data.order_id, order_number: data.order_number }]);
      }
    }
  } catch {
    /* local copy is already saved; WhatsApp still opens */
  }
}
