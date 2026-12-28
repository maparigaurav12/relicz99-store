'use client';

import { IconClose } from '@/components/icons';
import { useAuth } from '@/components/providers/AuthProvider';
import { useCart } from '@/components/providers/CartProvider';
import { useUI } from '@/components/providers/UIProvider';
import { evaluateCoupon, listableCoupon, moment, sortCouponsForBag } from '@/lib/coupons-client';
import { money } from '@/lib/format';
import { useEffect, useRef, useState } from 'react';

export function CouponModal() {
  const ui = useUI();
  const cart = useCart();
  const { signedIn, uid } = useAuth();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (ui.open === 'coupons') {
      if (!el.open) el.showModal();
      void refresh();
    } else if (el.open) el.close();
  }, [ui.open, signedIn]);

  async function refresh() {
    setLoading(true);
    setStatus('Loading coupons…');
    await cart.loadCoupons();
    setStatus('');
    setLoading(false);
  }

  const now = Date.now();
  const items = cart.dealItems();
  const who = { signedIn, userId: uid };
  const live = sortCouponsForBag(
    cart.coupons.filter(
      (c) => listableCoupon(c) && !(c.startsAt && now < moment(c.startsAt)) && !(c.expiresAt && now > moment(c.expiresAt, true)),
    ),
    items,
    who,
    cart.codes,
    now,
  );

  return (
    <dialog
      id="coupons"
      className="coupons"
      aria-labelledby="coupons-title"
      ref={dialogRef}
      onClose={() => {
        if (ui.open !== 'coupons') return;
        ui.closeModal();
      }}
    >
      <div className="coupons-head">
        <div>
          <p className="coupons-kicker">Relicz99 offers</p>
          <h2 id="coupons-title">Available coupons</h2>
        </div>
        <button type="button" className="icon" aria-label="Close coupons" onClick={() => ui.closeModal()}>
          <IconClose />
        </button>
      </div>
      <div className="coupons-body">
        <p className="coupons-status" role="status">
          {loading ? status : ''}
        </p>
        <ul className="coupon-list">
          {live.map((c) => {
            const applied = cart.codes.includes(c.code);
            const r = evaluateCoupon(c, items, now, who);
            return (
              <li key={c.code} className={'coupon-card' + (c.matchday ? ' is-matchday' : '') + (applied ? ' is-applied' : r.ok ? '' : ' is-off')}>
                <div className="coupon-top">
                  <span className="coupon-code">{c.code}</span>
                  <strong className="coupon-off">
                    {c.type === 'percent'
                      ? c.value + '% off' + (c.maxDiscount ? ' up to ' + money(c.maxDiscount) : '')
                      : money(c.value) + ' off'}
                  </strong>
                </div>
                <div className="coupon-do">
                  {applied ? (
                    <span className="coupon-applied">Applied</span>
                  ) : r.ok ? (
                    <button
                      type="button"
                      className="btn coupon-apply"
                      onClick={async () => {
                        const problem = await cart.addCode(c.code);
                        if (!problem) ui.openModal('cart');
                        else setStatus(problem);
                      }}
                    >
                      Apply
                    </button>
                  ) : (
                    <span className="coupon-note">{r.message}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {!live.length && !loading ? (
          <CouponsEmpty onRetry={refresh} />
        ) : null}
      </div>
    </dialog>
  );
}

function CouponsEmpty({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="coupons-state">
      <p className="coupons-state-title">No public coupons right now</p>
      <p>No public coupons are live right now — if you have a code, enter it in your bag.</p>
      <button type="button" className="btn btn-line" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}