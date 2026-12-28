'use client';

import { IconClose } from '@/components/icons';
import { useAuth } from '@/components/providers/AuthProvider';
import { authApi } from '@/lib/auth-client';
import { queryMoreReviews, toReview, type PublicReview } from '@/lib/exeqra-public';
import { storeConfig } from '@/lib/store-config';
import type { CatalogProduct } from '@/lib/types/product';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';

function Stars({ value }: { value: number | string }) {
  const n = Number(value);
  const pct = Math.min(100, Math.max(0, (n / 5) * 100));
  return (
    <div className="stars" aria-label={n + ' out of 5 stars'}>
      <span style={{ width: pct + '%' }}>
        <svg viewBox="0 0 120 24" aria-hidden="true">
          <path d="M12 2.6l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.6l-5.9 3.2 1.2-6.6L2.5 9.6l6.6-.9z" />
          <path d="M36 2.6l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L36 17.6l-5.9 3.2 1.2-6.6L26.5 9.6l6.6-.9z" />
          <path d="M60 2.6l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L60 17.6l-5.9 3.2 1.2-6.6L50.5 9.6l6.6-.9z" />
          <path d="M84 2.6l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L84 17.6l-5.9 3.2 1.2-6.6L74.5 9.6l6.6-.9z" />
          <path d="M108 2.6l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L108 17.6l-5.9 3.2 1.2-6.6L98.5 9.6l6.6-.9z" />
        </svg>
      </span>
    </div>
  );
}

function reviewDay(at: string) {
  if (!at) return '';
  const t = Date.parse(at);
  if (Number.isNaN(t)) return '';
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(t));
}

function ReviewItem({ r }: { r: PublicReview }) {
  const by = r.name || 'Relicz99 customer';
  const facts = [
    r.size && 'Bought size ' + r.size,
    r.fit && 'Fit ' + r.fit + '/5',
    r.quality && 'Quality ' + r.quality + '/5',
  ].filter(Boolean) as string[];
  return (
    <li className="review">
      <div className="review-by">
        <Stars value={r.rating} />
        <p>
          <strong>{by}</strong>
          {r.verified ? <span className="verified">Verified buyer</span> : null}
        </p>
        {reviewDay(r.at) ? <p className="review-day">{reviewDay(r.at)}</p> : null}
      </div>
      <div className="review-text">
        {r.title ? <h3>{r.title}</h3> : null}
        {r.text ? <p>{r.text}</p> : null}
        {facts.length ? (
          <ul className="pills">
            {facts.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </li>
  );
}

type WriteState = 'loading' | 'failed' | 'out' | 'blocked' | 'already' | 'form' | 'done';

type Eligibility = {
  can_review?: boolean;
  purchased?: boolean;
  already_reviewed?: boolean;
  purchased_size?: string;
};

export function ProductReviewsSection({
  product,
  initial,
  total: initialTotal,
  authRuntime,
}: {
  product: CatalogProduct;
  initial: PublicReview[];
  total: number;
  authRuntime: boolean;
}) {
  const auth = useAuth();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [list, setList] = useState(initial);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [moreError, setMoreError] = useState('');
  const [writeOpen, setWriteOpen] = useState(false);
  const [writeState, setWriteState] = useState<WriteState>('loading');
  const [formError, setFormError] = useState<Record<string, string>>({});
  const [purchasedSize, setPurchasedSize] = useState('');
  const [checkNonce, setCheckNonce] = useState(0);
  const [doneNote, setDoneNote] = useState({ public: '', verified: false });
  const sizes = product.sizes || storeConfig.sizes;
  const productId = product.productId || 'R99-P' + String(product.id).padStart(3, '0');
  const authOn = Boolean(authRuntime && auth.config?.enabled);

  const visible = list.length > 0 || authOn;
  const average = useMemo(() => {
    if (!list.length) return 0;
    return list.reduce((s, r) => s + r.rating, 0) / list.length;
  }, [list]);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (writeOpen) {
      if (!el.open) el.showModal();
    } else if (el.open) el.close();
  }, [writeOpen, visible]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#write-review') {
      setWriteOpen(true);
      document.getElementById('reviews-title')?.scrollIntoView();
    }
  }, []);

  useEffect(() => {
    if (!writeOpen || !authRuntime) return;
    let cancelled = false;
    setFormError({});
    if (auth.loading) {
      setWriteState('loading');
      return;
    }
    if (!auth.config?.enabled) {
      setWriteState('failed');
      return;
    }
    if (!auth.signedIn) {
      setWriteState('out');
      return;
    }
    setWriteState('loading');
    const q = new URLSearchParams({ product_id: productId, product_slug: product.slug });
    authApi('/api/reviews?' + q.toString())
      .then((data) => {
        if (cancelled) return;
        const info = data as Eligibility;
        setPurchasedSize(info.purchased_size || '');
        if (info.already_reviewed) setWriteState('already');
        else if (info.can_review) setWriteState('form');
        else setWriteState('blocked');
      })
      .catch((err: { status?: number }) => {
        if (cancelled) return;
        if (err.status === 401) setWriteState('out');
        else setWriteState('failed');
      });
    return () => {
      cancelled = true;
    };
  }, [writeOpen, authRuntime, auth.loading, auth.config?.enabled, auth.signedIn, product.slug, productId, checkNonce]);

  async function loadMore() {
    setMoreError('');
    try {
      const r = await queryMoreReviews(productId, page + 1);
      const more = r.records.map(toReview).filter((x): x is PublicReview => Boolean(x));
      setList((cur) => [...cur, ...more]);
      setPage((p) => p + 1);
      if (r.total != null) setTotal(Math.max(r.total, list.length + more.length));
    } catch {
      setMoreError('More reviews couldn’t load. Try again.');
    }
  }

  async function submitReview(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    const data = new FormData(f);
    const score = (k: string) => {
      const v = Number(data.get(k));
      return Number.isFinite(v) && v >= 1 && v <= 5 ? v : undefined;
    };
    const rating = score('rating');
    const errors: Record<string, string> = {};
    if (!rating) errors.rating = 'Choose a rating from 1 to 5.';
    const body: Record<string, unknown> = {
      product_slug: product.slug,
      product_id: productId,
      rating,
      fit_rating: score('fit_rating'),
      quality_rating: score('quality_rating'),
      review_title: String(data.get('review_title') || '').trim(),
      review_text: String(data.get('review_text') || '').trim(),
      purchased_size: String(data.get('purchased_size') || '') || undefined,
      display_consent: data.get('display_consent') === 'on',
    };
    if (Object.keys(errors).length) {
      setFormError(errors);
      return;
    }
    setFormError({});
    try {
      const { review } = (await authApi('/api/reviews', { method: 'POST', body })) as {
        review: { verified_purchase?: boolean };
      };
      setDoneNote({
        public: body.display_consent
          ? 'We check every review before it goes on this page.'
          : 'We’ll keep it to ourselves, as you asked.',
        verified: Boolean(review?.verified_purchase),
      });
      setWriteState('done');
    } catch (err) {
      const e = err as { status?: number; code?: string; message?: string; fields?: Record<string, string> };
      if (e.status === 401) {
        setWriteState('out');
        return;
      }
      if (e.status === 403 || e.code === 'not_purchased') {
        setWriteState('blocked');
        return;
      }
      if (e.status === 409 || e.code === 'already_reviewed') {
        setWriteState('already');
        return;
      }
      if (e.fields && Object.keys(e.fields).length) setFormError(e.fields);
      else setFormError({ form: e.message || 'Request failed' });
    }
  }

  function closeWrite() {
    setWriteOpen(false);
  }

  if (!visible) return null;

  return (
    <section className="reviews" data-reviews aria-labelledby="reviews-title">
      <div className="review-sum">
        <h2 className="big" id="reviews-title">
          Reviews
        </h2>
        {list.length ? (
          <div data-review-sum>
            <p className="review-score">{average.toFixed(1)}</p>
            <Stars value={average} />
            <p>
              {total > list.length
                ? 'From the ' + list.length + ' newest of ' + total + (total === 1 ? ' review' : ' reviews')
                : total + (total === 1 ? ' review' : ' reviews')}
            </p>
          </div>
        ) : (
          <div data-review-sum>
            <p className="review-none">Bought this one? Tell other buyers how it fits and feels.</p>
          </div>
        )}
        {authOn ? (
          <button
            type="button"
            className="btn btn-line"
            aria-haspopup="dialog"
            aria-controls="write-review"
            onClick={() => setWriteOpen(true)}
          >
            Write a review
          </button>
        ) : null}
      </div>
      <div>
        <ul className="review-list" data-review-list>
          {list.map((r, i) => (
            <ReviewItem key={r.at + i} r={r} />
          ))}
        </ul>
        {moreError ? (
          <p className="error" role="alert">
            {moreError}
          </p>
        ) : null}
        {total > list.length ? (
          <button type="button" className="btn btn-line" data-review-more onClick={loadMore}>
            Show more reviews
          </button>
        ) : null}
      </div>
      <dialog
        id="write-review"
        className="write-modal"
        aria-labelledby="write-review-title"
        ref={dialogRef}
        onClose={closeWrite}
      >
        <div className="write-modal-head">
          <h2 id="write-review-title">Write a review</h2>
          <button type="button" className="icon" aria-label="Close review form" onClick={closeWrite}>
            <IconClose />
          </button>
        </div>
        <div className="write" data-review-write>
          {writeState === 'loading' ? <p role="status">Checking whether you can review this jersey…</p> : null}
          {writeState === 'failed' ? (
            <div>
              <p>We couldn’t check your order. Check your internet.</p>
              <button type="button" className="link" onClick={() => setCheckNonce((n) => n + 1)}>
                Try again
              </button>
            </div>
          ) : null}
          {writeState === 'out' ? (
            <div>
              <h3>Sign in to write a review</h3>
              <p>Only customers who received this jersey can review it, so we need to know it’s you. You’ll come straight back here.</p>
              <Link className="btn btn-gold" href={'/account/?next=' + encodeURIComponent('jerseys/' + product.slug + '/')}>
                Sign in
              </Link>
            </div>
          ) : null}
          {writeState === 'blocked' ? (
            <div>
              <h3>Reviews are for buyers</h3>
              <p>You can write a review after this jersey has been delivered to you. We match reviews to orders on your account.</p>
            </div>
          ) : null}
          {writeState === 'already' ? (
            <div>
              <h3>You’ve already reviewed this jersey</h3>
              <p>Message us on WhatsApp if you need to change it.</p>
            </div>
          ) : null}
          {writeState === 'form' ? (
            <form onSubmit={submitReview} noValidate>
              <p>Share how this jersey fits and feels. Your review is marked Verified buyer because we matched it to your delivered order.</p>
              <fieldset className="rate">
                <legend>Your rating</legend>
                <div className="rate-stars">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <label key={n}>
                      <input type="radio" name="rating" value={n} />
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M12 2.600l2.900 6.100 6.600.9-4.800 4.600 1.200 6.600L12 17.600l-5.900 3.200 1.200-6.600L2.500 9.600l6.600-.9z" />
                      </svg>
                      <span className="sr">{n} star{n > 1 ? 's' : ''}</span>
                    </label>
                  ))}
                </div>
                {formError.rating ? (
                  <p className="error" role="alert">
                    {formError.rating}
                  </p>
                ) : null}
              </fieldset>
              {['fit_rating', 'quality_rating'].map((name) => (
                <fieldset className="scale" key={name}>
                  <legend>
                    {name === 'fit_rating' ? 'Fit' : 'Quality'} <span>optional</span>
                  </legend>
                  <div className="size-row">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <label className="size" key={n}>
                        <input type="radio" name={name} value={n} />
                        <span>{n}</span>
                      </label>
                    ))}
                  </div>
                  <p className="scale-ends">
                    <span>Poor</span>
                    <span>Great</span>
                  </p>
                </fieldset>
              ))}
              <div className="field">
                <label htmlFor="rv-size">Size you bought <span>optional</span></label>
                <select id="rv-size" name="purchased_size" defaultValue={purchasedSize}>
                  <option value="">Choose a size</option>
                  {sizes.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="rv-title">Title <span>optional</span></label>
                <input id="rv-title" name="review_title" type="text" maxLength={120} />
              </div>
              <div className="field">
                <label htmlFor="rv-text">Your review <span>optional</span></label>
                <textarea id="rv-text" name="review_text" rows={5} maxLength={3000} />
              </div>
              <label className="agree">
                <input type="checkbox" name="display_consent" />
                <span>Show my review on this site with my first name and last initial.</span>
              </label>
              {formError.form ? (
                <p className="error" role="alert">
                  {formError.form}
                </p>
              ) : null}
              <div className="save-row">
                <button type="submit" className="btn btn-gold">
                  Send review
                </button>
                <button type="button" className="btn btn-line" onClick={closeWrite}>
                  Close
                </button>
              </div>
            </form>
          ) : null}
          {writeState === 'done' ? (
            <div className="write-done" tabIndex={-1}>
              <h3>Submitted for review. Thank you!</h3>
              <p>{doneNote.public}</p>
              {doneNote.verified ? <p>We matched it to your order, so it’ll carry the Verified buyer mark.</p> : null}
            </div>
          ) : null}
        </div>
      </dialog>
    </section>
  );
}
