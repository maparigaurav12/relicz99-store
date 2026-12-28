import { storeConfig } from '@/lib/store-config';
import { money, priceOf } from '@/lib/format';
import type { CatalogProduct } from '@/lib/types/product';

export type DealLines = {
  codes?: string[];
  discount?: number;
  total: number;
  subtotal: number;
  referral?: string;
  creator?: string;
};

export const waLink = (number: string, text?: string) =>
  'https://wa.me/' + number + (text ? '?text=' + encodeURIComponent(text) : '');

export const questionMessage = (p: Pick<CatalogProduct, 'name' | 'url'>) =>
  'Hi! I have a question about this jersey:\n\nProduct: ' + p.name + '\nProduct Link: ' + p.url;

const dealLines = (deal?: DealLines | null) =>
  deal
    ? [
        ...(deal.codes?.length ? ['Coupon: ' + deal.codes.join(', ')] : []),
        ...(deal.discount ? ['Discount: −' + money(deal.discount), 'Estimated total: ' + money(deal.total)] : []),
        ...(deal.referral ? ['Referral Code: ' + deal.referral] : []),
        ...(deal.creator ? ['Creator Code: ' + deal.creator] : []),
      ]
    : [];

export function bagMessage({
  lines,
  deal,
  contact = '',
  reminder = false,
}: {
  lines: { product: CatalogProduct; size: string; quantity: number }[];
  deal: DealLines;
  contact?: string;
  reminder?: boolean;
}) {
  return [
    reminder ? 'Hi! Could you remind me about this bag tomorrow?' : "Hi! I'd like to order these jerseys:",
    '',
    ...lines.flatMap(({ product: p, size, quantity }, i) => [
      i + 1 + '. ' + p.name,
      ...(p.season ? ['Season: ' + p.season] : []),
      ...(p.version ? ['Version: ' + p.version] : []),
      'Size: ' + size,
      'Quantity: ' + quantity,
      'Price: ' +
        money(priceOf(p, size) * quantity) +
        (quantity > 1 ? ' (' + money(priceOf(p, size)) + ' × ' + quantity + ')' : ''),
      'Link: ' + p.url,
      '',
    ]),
    'Subtotal: ' + money(deal.subtotal),
    ...dealLines(deal),
    ...(deal.discount ? [] : ['Estimated total: ' + money(deal.total)]),
    ...(contact ? ['Contact me on: ' + contact] : []),
    ...(reminder ? [] : ['', 'Please confirm availability and ordering details.']),
  ].join('\n');
}

export function orderMessage({
  product,
  size,
  quantity = 1,
  name = '',
  pincode = '',
  deal,
}: {
  product: CatalogProduct;
  size: string;
  quantity?: number;
  name?: string;
  pincode?: string;
  deal?: DealLines | null;
}) {
  const unit = priceOf(product, size);
  const total =
    quantity > 1
      ? money(unit * quantity) + ' (' + money(unit) + ' × ' + quantity + ')'
      : money(unit);
  return [
    "Hi! I'm interested in ordering:",
    '',
    'Product: ' + product.name,
    ...(product.season ? ['Season: ' + product.season] : []),
    ...(product.version ? ['Version: ' + product.version] : []),
    'Size: ' + size,
    'Quantity: ' + quantity,
    'Price: ' + total,
    ...dealLines(deal),
    'Product Link: ' + product.url,
    ...(name ? ['Name: ' + name] : []),
    ...(pincode ? ['Delivery PIN code: ' + pincode] : []),
    '',
    'Please confirm availability and ordering details.',
  ].join('\n');
}

export const storeWhatsApp = () => ({
  number: storeConfig.whatsappNumber,
  display: storeConfig.whatsappDisplay,
});

export const requestMessage = (wanted = '', sport?: string) => [
  "Hi! I'm looking for a jersey I can't find on your website:",
  '',
  ...(sport ? ['Sport: ' + sport] : []),
  'Team or player: ' + (wanted || ''),
  'Season:',
  'Size:',
];

export const requestLabel = (wanted?: string) =>
  wanted
    ? 'Request “' + (wanted.length > 32 ? wanted.slice(0, 31).trim() + '…' : wanted) + '” on WhatsApp'
    : 'Request a jersey on WhatsApp';

export function requestWaHref(wanted = '', sport?: string) {
  return waLink(storeConfig.whatsappNumber, requestMessage(wanted, sport).join('\n'));
}