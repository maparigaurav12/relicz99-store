'use client';

import { IconHeart } from '@/components/icons';
import { useAuth } from '@/components/providers/AuthProvider';
import { useCart } from '@/components/providers/CartProvider';
import { useGuestCheckout } from '@/components/providers/GuestCheckoutProvider';
import { useUI } from '@/components/providers/UIProvider';
import { useWishlist } from '@/components/providers/WishlistProvider';
import * as analytics from '@/lib/analytics';
import { useReferralCode } from '@/hooks/useReferralCode';
import { dealFor } from '@/lib/coupons-client';
import { money, priceOf } from '@/lib/format';
import { addedToBagMessage, readOrderFields } from '@/lib/order-form-state';
import { questionMessage, orderMessage, waLink } from '@/lib/whatsapp';
import { storeConfig } from '@/lib/store-config';
import type { CatalogProduct } from '@/lib/types/product';
import { useEffect, useMemo, useState } from 'react';

type AddedState = { html: string; showCart: boolean } | null;

export function ProductOrderForm({
  product,
  idPrefix,
  orderButtonId,
  onOrderChange,
}: {
  product: CatalogProduct;
  idPrefix: string;
  orderButtonId?: string;
  onOrderChange?: (detail: { size: string; quantity: number }) => void;
}) {
  const cart = useCart();
  const wishlist = useWishlist();
  const ui = useUI();
  const { signedIn, uid } = useAuth();
  const checkout = useGuestCheckout();
  const referral = useReferralCode();
  const uidField = idPrefix + '-qty';
  const sizes = product.sizes || storeConfig.sizes;
  const openSizes = sizes.filter((s) => !(product.soldOutSizes || []).includes(s));
  const defaultSize = openSizes.includes('M') ? 'M' : openSizes[0] || 'M';
  const [size, setSize] = useState(defaultSize);
  const [qty, setQty] = useState(1);
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [extraOpen, setExtraOpen] = useState(false);
  const [sizeError, setSizeError] = useState('');
  const [qtyError, setQtyError] = useState('');
  const [pinError, setPinError] = useState('');
  const [added, setAdded] = useState<AddedState>(null);
  const fallbackWa = useMemo(
    () => waLink(storeConfig.whatsappNumber, questionMessage(product)),
    [product],
  );

  const id = (n: string) => idPrefix + '-' + n;
  const quantityRaw = String(qty);

  const who = useMemo(() => ({ signedIn, userId: uid }), [signedIn, uid]);

  useEffect(() => {
    if (cart.codes.length) cart.loadCoupons();
  }, [cart]);

  const deal = useMemo(() => {
    const { errors, quantity } = readOrderFields(size, quantityRaw, pin);
    const next = errors.quantity
      ? dealFor(cart.coupons, cart.codes, [], who)
      : dealFor(
          cart.coupons,
          cart.codes,
          [{ id: product.id, category: product.category, price: priceOf(product, size), quantity }],
          who,
        );
    return referral ? { ...next, referral } : next;
  }, [cart.coupons, cart.codes, product, size, quantityRaw, pin, who, referral]);

  const waOrder = useMemo(() => {
    const { errors } = readOrderFields(size, quantityRaw, pin);
    if (Object.keys(errors).length) return fallbackWa;
    return waLink(
      storeConfig.whatsappNumber,
      orderMessage({ product, size, quantity: qty, name, pincode: pin, deal }),
    );
  }, [product, size, qty, name, pin, deal, fallbackWa, quantityRaw]);

  const totalText = useMemo(() => {
    const { errors } = readOrderFields(size, quantityRaw, pin);
    if (errors.quantity) return '';
    if (deal.discount) {
      return deal.codes.join(', ') + ': ' + money(deal.discount) + ' off. Estimated total ' + money(deal.total);
    }
    const unit = priceOf(product, size);
    return qty > 1 ? qty + ' jerseys, ' + money(unit * qty) : '';
  }, [size, quantityRaw, pin, deal, product, qty]);

  useEffect(() => {
    onOrderChange?.({ size, quantity: qty });
  }, [size, qty, onOrderChange]);

  const validate = (keys: ('size' | 'quantity' | 'pincode')[]) => {
    if (product.awaitingLive) {
      setAdded({ html: 'One moment, the current price is still loading.', showCart: false });
      return false;
    }
    if (product.priceUnavailable) {
      setAdded({
        html: 'The current price couldn’t load. Refresh the page to try again.',
        showCart: false,
      });
      return false;
    }
    const { errors } = readOrderFields(size, quantityRaw, pin);
    if (keys.includes('size')) setSizeError(errors.size || '');
    if (keys.includes('quantity')) setQtyError(errors.quantity || '');
    if (keys.includes('pincode')) {
      setPinError(errors.pincode || '');
      if (errors.pincode) setExtraOpen(true);
    }
    const first = keys.find((k) => errors[k]);
    return !first;
  };

  const addToBag = () => {
    if (!validate(['size', 'quantity'])) return;
    const { quantity } = readOrderFields(size, quantityRaw, pin);
    const problem = cart.add(product.id, size, quantity);
    analytics.addToCart(product, size, quantity, priceOf(product, size));
    setAdded({
      html: addedToBagMessage(size, quantity, problem),
      showCart: true,
    });
  };

  return (
    <form
      className="order"
      data-order={product.id}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
      }}
    >
      <fieldset
        className={'sizes' + (sizeError ? ' bad' : '')}
        aria-describedby={
          (product.version === 'Player Version' ? id('fit') + ' ' : '') + id('size-error')
        }
      >
        <legend>Select a size</legend>
        <div className="size-row">
          {sizes.map((s) => {
            const out = (product.soldOutSizes || []).includes(s);
            const low = !out && (product.lowSizes || []).includes(s);
            return (
              <label key={s} className={'size' + (out ? ' is-out' : '')}>
                <input
                  type="radio"
                  name={idPrefix + '-size'}
                  value={s}
                  disabled={out}
                  checked={size === s}
                  onChange={() => {
                    setSize(s);
                    setSizeError('');
                  }}
                />
                <span>
                  {s}
                  {out ? <span className="sr"> sold out</span> : null}
                  {low ? <small>Low stock</small> : null}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <button type="button" className="link size-guide-open" onClick={() => ui.openModal('sizeGuide')}>
        Size guide
      </button>
      {product.version === 'Player Version' ? (
        <p className="fit-note" id={id('fit')}>
          Slimmer, athletic fit. Size up for a relaxed fit.
        </p>
      ) : null}
      <p className="error" id={id('size-error')} data-error="size" role="alert">
        {sizeError}
      </p>
      <div className="buy-row">
        <label className="sr" htmlFor={uidField}>
          Quantity
        </label>
        <div className="qty">
          <button
            type="button"
            data-step="-1"
            aria-label="Remove one"
            disabled={qty <= 1}
            onClick={() => setQty((q) => Math.max(1, q - 1))}
          >
            −
          </button>
          <input
            id={uidField}
            name="quantity"
            type="number"
            inputMode="numeric"
            min={1}
            max={storeConfig.maxQuantity}
            value={qty}
            aria-describedby={id('qty-error')}
            onChange={(e) =>
              setQty(Math.min(storeConfig.maxQuantity, Math.max(1, Number(e.target.value) || 1)))
            }
          />
          <button
            type="button"
            data-step="1"
            aria-label="Add one"
            disabled={qty >= storeConfig.maxQuantity}
            onClick={() => setQty((q) => Math.min(storeConfig.maxQuantity, q + 1))}
          >
            +
          </button>
        </div>
        <a
          id={orderButtonId}
          className="btn"
          data-order-now
          href={waOrder}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            if (!validate(['size', 'quantity', 'pincode'])) {
              e.preventDefault();
              return;
            }
            const lines = [{ product, size, quantity: qty, price: priceOf(product, size) }];
            const enquiry = {
              lines: [{ product, size, quantity: qty }],
              whatsappMessage: orderMessage({ product, size, quantity: qty, name, pincode: pin, deal }),
              customerName: name,
              pincode: pin,
              couponCodes: deal.codes,
              notes: deal.referral ? 'Referral Code: ' + deal.referral : '',
              sourceUrl: product.url,
            };
            if (signedIn) {
              analytics.checkoutEnquiry({ source: 'product', lines, deal });
            }
            checkout.startOrder(e, {
              href: waOrder,
              enquiry,
              prefillName: name,
              onOpened: () => {
                if (!signedIn) analytics.checkoutEnquiry({ source: 'product', lines, deal });
              },
            });
          }}
        >
          Order Now on WhatsApp
        </a>
      </div>
      <div className="bag-row">
        <button type="button" className="btn btn-line" data-add onClick={addToBag}>
          Add to bag
        </button>
        <button
          type="button"
          className="save"
          data-save={product.id}
          aria-pressed={wishlist.has(product.id)}
          aria-label={'Save ' + product.name}
          onClick={() => wishlist.toggle(product.id)}
        >
          <IconHeart />
        </button>
      </div>
      <div className="added" data-added role="status">
        {added ? (
          <>
            <p>{added.html}</p>
            {added.showCart ? (
              <button type="button" className="link" data-open="cart" onClick={() => ui.openModal('cart')}>
                View bag
              </button>
            ) : null}
          </>
        ) : null}
      </div>
      <p className="error" id={id('qty-error')} data-error="quantity" role="alert">
        {qtyError}
      </p>
      <output className="total" data-total>
        {totalText}
      </output>
      <p className="fine">Opens WhatsApp with your order filled in. We confirm availability and delivery there.</p>
      <details className="extra" open={extraOpen} onToggle={(e) => setExtraOpen((e.target as HTMLDetailsElement).open)}>
        <summary>
          Add your name and PIN code <span>(optional)</span>
        </summary>
        <div className="extra-fields">
          <div>
            <label htmlFor={id('name')}>Name</label>
            <input
              id={id('name')}
              name="name"
              autoComplete="name"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor={id('pin')}>Delivery PIN code</label>
            <input
              id={id('pin')}
              name="pincode"
              inputMode="numeric"
              autoComplete="postal-code"
              maxLength={6}
              aria-describedby={id('pin-error')}
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                setPinError('');
              }}
            />
            <p className="error" id={id('pin-error')} data-error="pincode" role="alert">
              {pinError}
            </p>
          </div>
        </div>
      </details>
      <div className="sent" data-sent hidden tabIndex={-1}>
        <p>
          <strong>Send the message in WhatsApp to place your enquiry.</strong> Your order is confirmed only when we
          reply.
        </p>
      </div>
    </form>
  );
}