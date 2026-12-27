'use client';

import { Price } from '@/components/Price';
import { ProductMatchdayOffer } from '@/components/ProductMatchdayOffer';
import { ProductMoreFromTeam } from '@/components/ProductMoreFromTeam';
import { ProductStickyBar } from '@/components/ProductStickyBar';
import { useCart } from '@/components/providers/CartProvider';
import { useUI } from '@/components/providers/UIProvider';
import { useWishlist } from '@/components/providers/WishlistProvider';
import * as analytics from '@/lib/analytics';
import { money, priceOf } from '@/lib/format';
import { orderMessage, waLink } from '@/lib/whatsapp';
import { storeConfig } from '@/lib/store-config';
import type { CatalogProduct } from '@/lib/types/product';
import { Suspense, useEffect, useMemo, useState } from 'react';

const ORDER_BTN_ID = 'pdp-order-now';

export function ProductDetailClient({
  product,
  siblings = [],
}: {
  product: CatalogProduct;
  siblings?: CatalogProduct[];
}) {
  const cart = useCart();
  const wishlist = useWishlist();
  const ui = useUI();
  const sizes = product.sizes || storeConfig.sizes;
  const openSizes = sizes.filter((s) => !(product.soldOutSizes || []).includes(s));
  const defaultSize = openSizes.includes('M') ? 'M' : openSizes[0] || 'M';
  const [size, setSize] = useState(defaultSize);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState('');
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');

  useEffect(() => {
    void analytics.viewItem(product);
  }, [product]);

  const total = useMemo(() => priceOf(product, size) * qty, [product, size, qty]);
  const waOrder = waLink(
    storeConfig.whatsappNumber,
    orderMessage({ product, size, quantity: qty, name, pincode: pin }),
  );

  return (
    <div className="buy">
      <p className="buy-team">
        {product.team}
        {product.season ? ', Season ' + product.season : ''}
      </p>
      <h1>{product.name}</h1>
      <p className="buy-price">
        <Price product={product} />
      </p>
      <Suspense fallback={null}>
        <ProductMatchdayOffer product={product} size={size} livePrice={total / qty} />
      </Suspense>
      <div className="version-row">
        {product.version ? <span className="version-tag">{product.version}</span> : null}
        <button type="button" className="link" onClick={() => ui.openModal('versions')}>
          Player vs Fan Version
        </button>
      </div>
      {product.soldOut ? (
        <p className="sold-note">Sold out right now.</p>
      ) : (
        <form
          className="order"
          onSubmit={(e) => e.preventDefault()}
        >
          <fieldset className="sizes">
            <legend>Select a size</legend>
            <div className="size-row">
              {sizes.map((s) => {
                const out = (product.soldOutSizes || []).includes(s);
                return (
                  <label key={s} className={'size' + (out ? ' is-out' : '')}>
                    <input
                      type="radio"
                      name="size"
                      value={s}
                      disabled={out}
                      checked={size === s}
                      onChange={() => setSize(s)}
                    />
                    <span>{s}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <button type="button" className="link size-guide-open" onClick={() => ui.openModal('sizeGuide')}>
            Size guide
          </button>
          {product.version === 'Player Version' ? (
            <p className="fit-note">Slimmer, athletic fit. Size up for a relaxed fit.</p>
          ) : null}
          <div className="buy-row">
            <div className="qty">
              <button type="button" aria-label="Remove one" onClick={() => setQty((q) => Math.max(1, q - 1))}>
                −
              </button>
              <input
                type="number"
                min={1}
                max={storeConfig.maxQuantity}
                value={qty}
                onChange={(e) => setQty(Math.min(storeConfig.maxQuantity, Math.max(1, Number(e.target.value) || 1)))}
              />
              <button type="button" aria-label="Add one" onClick={() => setQty((q) => Math.min(storeConfig.maxQuantity, q + 1))}>
                +
              </button>
            </div>
            <a
              id={ORDER_BTN_ID}
              className="btn"
              href={waOrder}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => analytics.checkoutEnquiry({ source: 'product' })}
            >
              Order now on WhatsApp
            </a>
          </div>
          <div className="bag-row">
            <button
              type="button"
              className="btn btn-line"
              onClick={() => {
                const msg = cart.add(product.id, size, qty);
                setAdded(msg || 'Added to your bag.');
                setTimeout(() => setAdded(''), 3000);
              }}
            >
              Add to bag
            </button>
            <button
              type="button"
              className="save"
              aria-pressed={wishlist.has(product.id)}
              aria-label={'Save ' + product.name}
              onClick={() => wishlist.toggle(product.id)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 20.2 4.4 12.7a4.8 4.8 0 0 1 6.8-6.8l.8.8.8-.8a4.8 4.8 0 0 1 6.8 6.8Z" />
              </svg>
            </button>
          </div>
          {added ? (
            <div className="added" role="status">
              {added}
            </div>
          ) : null}
          <output className="total">{money(total)}</output>
          <p className="fine">Opens WhatsApp with your order filled in. We confirm availability and delivery there.</p>
          <details className="extra">
            <summary>
              Add your name and PIN code <span>(optional)</span>
            </summary>
            <div className="extra-fields">
              <div>
                <label htmlFor="o-name">Name</label>
                <input id="o-name" name="name" autoComplete="name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <label htmlFor="o-pin">Delivery PIN code</label>
                <input id="o-pin" name="pincode" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value)} />
              </div>
            </div>
          </details>
          <div className="sent" role="status" hidden>
            <p>
              <strong>Send the message in WhatsApp to place your enquiry.</strong> Your order is confirmed only when we
              reply.
            </p>
          </div>
        </form>
      )}
      <dl className="terms">
        <div>
          <dt>Payment</dt>
          <dd>Nothing is charged on this website.</dd>
        </div>
        <div>
          <dt>Delivery</dt>
          <dd>Ask us for the time and charge to your PIN code.</dd>
        </div>
        <div>
          <dt>Returns</dt>
          <dd>Check the terms with us before you confirm.</dd>
        </div>
      </dl>
      <ProductMoreFromTeam product={product} siblings={siblings} />
      <ProductStickyBar product={product} size={size} quantity={qty} orderButtonId={ORDER_BTN_ID} />
    </div>
  );
}