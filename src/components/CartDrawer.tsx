'use client';

import { ProductPhoto } from '@/components/ProductPhoto';
import { IconClose } from '@/components/icons';
import { useAuth } from '@/components/providers/AuthProvider';
import { useCart } from '@/components/providers/CartProvider';
import { useGuestCheckout } from '@/components/providers/GuestCheckoutProvider';
import { useUI } from '@/components/providers/UIProvider';
import * as analytics from '@/lib/analytics';
import { money, priceOf } from '@/lib/format';
import { bagMessage, waLink } from '@/lib/whatsapp';
import { storeConfig } from '@/lib/store-config';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

export function CartDrawer() {
  const ui = useUI();
  const cart = useCart();
  const { signedIn, config } = useAuth();
  const checkout = useGuestCheckout();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (ui.open === 'cart') {
      if (!el.open) el.showModal();
      setSent(false);
    } else if (ui.open === 'coupons') {
      /* keep the bag open under the coupon list */
    } else if (el.open) el.close();
  }, [ui.open]);

  const rows = cart.bagLinesWithProduct();
  const live = rows.filter((r) => !r.gone);
  const deal = cart.deal;
  const orderHref = waLink(
    storeConfig.whatsappNumber,
    bagMessage({
      lines: live.map(({ line, product }) => ({ product, size: line.size, quantity: line.quantity })),
      deal: { ...deal, subtotal: deal.subtotal, total: deal.total },
    }),
  );

  return (
    <dialog
      id="cart"
      className="sheet drawer"
      aria-labelledby="cart-title"
      ref={dialogRef}
      onClose={() => {
        if (ui.open === 'coupons') return;
        ui.closeModal();
      }}
    >
      <div className="drawer-head">
        <h2 id="cart-title">
          Your bag <span className="picked">{live.reduce((n, r) => n + r.line.quantity, 0) || ''}</span>
        </h2>
        <button type="button" className="icon" aria-label="Close your bag" onClick={() => ui.closeModal()}>
          <IconClose />
        </button>
      </div>
      <div className="drawer-body">
        <ul className="lines">
          {rows.map(({ line, product, gone }) => (
            <li key={line.id + line.size} className={'line' + (gone ? ' is-gone' : '')}>
              <Link className="line-photo" href={'/jerseys/' + product.slug + '/'} tabIndex={-1} aria-hidden="true">
                <ProductPhoto product={product} size="96px" />
              </Link>
              <div className="line-text">
                <h3>
                  <Link href={'/jerseys/' + product.slug + '/'}>{product.name}</Link>
                </h3>
                {product.version ? <p className="card-version">{product.version}</p> : null}
                <p className="line-size">
                  Size {line.size}
                  {!gone && line.quantity > 1 ? ', ' + money(priceOf(product, line.size)) + ' each' : null}
                </p>
                {gone ? <p className="error">Sold out. This isn’t in your total.</p> : null}
                <div className="line-row">
                  {!gone ? (
                    <div className="qty">
                      <button
                        type="button"
                        aria-label={'Remove one ' + product.name}
                        disabled={line.quantity <= 1}
                        onClick={() => cart.updateQty(line.id, line.size, line.quantity - 1)}
                      >
                        −
                      </button>
                      <span aria-hidden="true">{line.quantity}</span>
                      <button
                        type="button"
                        aria-label={'Add one ' + product.name}
                        disabled={line.quantity >= 10}
                        onClick={() => cart.updateQty(line.id, line.size, line.quantity + 1)}
                      >
                        +
                      </button>
                    </div>
                  ) : null}
                  <button type="button" className="link quiet" onClick={() => cart.remove(line.id, line.size)}>
                    Remove
                  </button>
                  {!gone ? <p className="line-price">{money(priceOf(product, line.size) * line.quantity)}</p> : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
        <p className="sr" role="status" />
        {!rows.length ? (
          <div className="drawer-empty" data-bag-empty>
            <p className="drawer-title">Nothing here yet</p>
            <p>Add jerseys from any page and send them in one WhatsApp message.</p>
            <div className="ctas">
              <Link className="btn" href="/jerseys/">
                Shop jerseys
              </Link>
              <button type="button" className="btn btn-line" onClick={() => ui.openModal('wishlist')}>
                Saved jerseys
              </button>
            </div>
          </div>
        ) : null}
        <div className="bag-extras" data-bag-extras hidden={!rows.length}>
            <div className="froms" data-from />
            <div className="promo-block">
              <p className="promo-label">Promo or creator code</p>
              <ul className="codes">
                {deal.results.map((r) => (
                  <li key={r.code} className={'code' + (r.ok ? '' : ' is-off')}>
                    <div>
                      <strong>{r.code}</strong>
                      <span>{r.ok ? (r.discount ? money(r.discount) + ' off. ' : '') + r.note : r.message}</span>
                    </div>
                    <button type="button" className="link quiet" onClick={() => cart.removeCode(r.code)}>
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
              {!signedIn ? (
                <div className="promo-gate">
                  <p>{config?.enabled ? 'Sign in to apply coupon codes.' : 'Sign in to apply coupon codes. Accounts aren’t open yet, so codes can’t be used for now.'}</p>
                  <Link className="btn btn-line" href="/account/">
                    Sign in
                  </Link>
                </div>
              ) : (
                <form
                  className="promo"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const problem = await cart.addCode(code);
                    setCodeError(problem);
                    if (!problem) {
                      setCode('');
                      analytics.applyCoupon(code, { discount: deal.discount, value: deal.total });
                    }
                  }}
                >
                  <label className="sr" htmlFor="promo-code">
                    Promo or creator code
                  </label>
                  <input
                    id="promo-code"
                    name="code"
                    placeholder="Enter code"
                    maxLength={24}
                    autoComplete="off"
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value);
                      setCodeError('');
                    }}
                  />
                  <button className="btn" type="submit">
                    Apply
                  </button>
                  {codeError ? (
                    <p className="error" role="alert">
                      {codeError}
                    </p>
                  ) : null}
                  <p className="promo-more">
                    <button type="button" className="link" onClick={() => ui.openModal('coupons')}>
                      View coupons
                    </button>
                  </p>
                </form>
              )}
            </div>
            <details className="extra">
              <summary>Save it for later or get a reminder</summary>
              <form className="later" data-later>
                <p>
                  Your bag stays in this browser until you empty it. If you’d like a nudge, ask us on WhatsApp. We only message you if you send this.
                </p>
                <label htmlFor="later-contact">
                  Remind me on another number or email <span>(optional)</span>
                </label>
                <input id="later-contact" name="contact" maxLength={80} autoComplete="off" />
                <a
                  className="btn btn-line btn-full"
                  data-later-send
                  target="_blank"
                  rel="noopener noreferrer"
                  href={waLink(storeConfig.whatsappNumber, 'Hi! Could you remind me about this bag tomorrow?')}
                >
                  Ask for a reminder on WhatsApp
                </a>
              </form>
            </details>
          </div>
      </div>
      {live.length > 0 ? (
        <div className="drawer-foot" data-bag-foot>
          <dl className="sums">
            <div>
              <dt>Subtotal</dt>
              <dd>{money(deal.subtotal)}</dd>
            </div>
            {deal.discount > 0 ? (
              <div className="savings">
                <dt>You save</dt>
                <dd>−{money(deal.discount)}</dd>
              </div>
            ) : null}
            <div className="sum-total">
              <dt>Estimated total</dt>
              <dd>{money(deal.total)}</dd>
            </div>
          </dl>
          <a
            className="btn btn-gold btn-full"
            target="_blank"
            rel="noopener noreferrer"
            href={orderHref}
            onClick={(e) => {
              const lines = live.map(({ line, product }) => ({
                product,
                size: line.size,
                quantity: line.quantity,
                price: priceOf(product, line.size),
              }));
              const enquiry = {
                lines: live.map(({ line, product }) => ({ product, size: line.size, quantity: line.quantity })),
                whatsappMessage: bagMessage({
                  lines: live.map(({ line, product }) => ({ product, size: line.size, quantity: line.quantity })),
                  deal: { ...deal, subtotal: deal.subtotal, total: deal.total },
                }),
                couponCodes: deal.codes,
                notes: deal.referral ? 'Referral Code: ' + deal.referral : '',
              };
              if (signedIn) {
                analytics.checkoutEnquiry({
                  lines,
                  deal,
                  source: 'bag',
                });
              }
              checkout.startOrder(e, {
                href: orderHref,
                enquiry,
                onOpened: () => {
                  if (!signedIn) {
                    analytics.checkoutEnquiry({
                      lines,
                      deal,
                      source: 'bag',
                    });
                  }
                  setSent(true);
                },
              });
              if (signedIn) setSent(true);
            }}
          >
            Order bag on WhatsApp
          </a>
          <p className="fine">Nothing is charged here. We confirm availability, delivery and any code on WhatsApp.</p>
          {!sent ? null : (
            <div className="bag-sent" role="status">
              <p>
                <strong>Send the message in WhatsApp to place your enquiry.</strong> Your order is confirmed only when we reply.
              </p>
              <button type="button" className="link" onClick={() => cart.clear()}>
                Sent it? Empty the bag
              </button>
            </div>
          )}
        </div>
      ) : null}
    </dialog>
  );
}