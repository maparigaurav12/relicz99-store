'use client';

import { IconClose } from '@/components/icons';
import { useGuestCheckout } from '@/components/providers/GuestCheckoutProvider';
import { showPhone } from '@/lib/auth-client';
import { validateGuestDetails, type GuestDetailErrors } from '@/lib/guest-details';
import Link from 'next/link';
import { FormEvent, useEffect, useRef, useState } from 'react';

export function GuestDetailsModal() {
  const checkout = useGuestCheckout();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<GuestDetailErrors>({});

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (checkout.pending) {
      if (!el.open) el.showModal();
      nameRef.current?.focus();
    } else if (el.open) {
      el.close();
    }
  }, [checkout.pending]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (checkout.busy) return;
    const checked = validateGuestDetails(checkout.form);
    setErrors(checked.errors);
    if (!checked.values) {
      const first = checked.errors.name ? 'guest-name' : checked.errors.phone ? 'guest-phone' : 'guest-email';
      document.getElementById(first)?.focus();
      return;
    }
    checkout.submitDetails(checked.values);
  };

  return (
    <>
      <dialog
        id="guest-details"
        className="guest-modal"
        aria-labelledby="guest-details-title"
        aria-describedby="guest-details-copy"
        ref={dialogRef}
        onCancel={(e) => {
          if (checkout.busy) e.preventDefault();
        }}
        onClose={() => {
          if (checkout.pending && !checkout.busy) checkout.close();
        }}
      >
        <div className="guest-modal-head">
          <h2 id="guest-details-title">Your jersey is just a step away!</h2>
          <button
            type="button"
            className="icon"
            aria-label="Close"
            disabled={checkout.busy}
            onClick={() => dialogRef.current?.close()}
          >
            <IconClose />
          </button>
        </div>
        <form className="guest-modal-form" noValidate onSubmit={onSubmit}>
          <div className="guest-modal-body">
          <p id="guest-details-copy">
            Share your details so we can help you with your order. You can also continue without filling them in.
          </p>
          <div className="field">
            <label htmlFor="guest-name">Full Name</label>
            <input
              ref={nameRef}
              id="guest-name"
              name="name"
              autoComplete="name"
              maxLength={120}
              value={checkout.form.name}
              aria-invalid={Boolean(errors.name) || undefined}
              aria-describedby="guest-name-error"
              disabled={checkout.busy}
              onChange={(e) => {
                checkout.setForm({ ...checkout.form, name: e.target.value });
                if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
              }}
            />
            <p className="error" id="guest-name-error" role="alert">
              {errors.name || ''}
            </p>
          </div>
          <div className="field">
            <label htmlFor="guest-phone">WhatsApp Number</label>
            <div className="with-prefix">
              <span data-prefix>+91</span>
              <input
                id="guest-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                maxLength={20}
                value={checkout.form.phone}
                aria-invalid={Boolean(errors.phone) || undefined}
                aria-describedby="guest-phone-error"
                disabled={checkout.busy}
                onChange={(e) => {
                  checkout.setForm({ ...checkout.form, phone: e.target.value });
                  if (errors.phone) setErrors((prev) => ({ ...prev, phone: undefined }));
                }}
                onBlur={() => {
                  const checked = validateGuestDetails({
                    name: checkout.form.name || 'Guest',
                    phone: checkout.form.phone,
                    email: '',
                  });
                  if (checked.values?.phone.startsWith('+91')) {
                    checkout.setForm({ ...checkout.form, phone: showPhone(checked.values.phone) });
                  }
                }}
              />
            </div>
            <p className="error" id="guest-phone-error" role="alert">
              {errors.phone || ''}
            </p>
          </div>
          <div className="field">
            <label htmlFor="guest-email">
              Email Address <span>(optional)</span>
            </label>
            <input
              id="guest-email"
              name="email"
              type="email"
              autoComplete="email"
              maxLength={200}
              value={checkout.form.email}
              aria-invalid={Boolean(errors.email) || undefined}
              aria-describedby="guest-email-error"
              disabled={checkout.busy}
              onChange={(e) => {
                checkout.setForm({ ...checkout.form, email: e.target.value });
                if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
              }}
            />
            <p className="error" id="guest-email-error" role="alert">
              {errors.email || ''}
            </p>
          </div>
          </div>
          <div className="guest-modal-actions">
          <button className="btn btn-gold btn-full" type="submit" disabled={checkout.busy}>
            Order Now on WhatsApp
          </button>
          <button
            className="btn btn-line btn-full"
            type="button"
            disabled={checkout.busy}
            onClick={() => {
              setErrors({});
              checkout.continueAsGuest();
            }}
          >
            Continue as Guest
          </button>
          <p className="fine">
            No account registration required. Opening WhatsApp does not confirm an order. See our{' '}
            <Link href="/help/#privacy">privacy note</Link>.
          </p>
          </div>
        </form>
      </dialog>
    </>
  );
}
