// Write a review, on a jersey's page. Firebase loads only once someone presses the button.
import { $, $$, root, setError } from './ui.js';
import { api, authEnabled, busy, currentUser, problem } from './auth.js';

export async function start({ product }) {
  if (!(await authEnabled())) return; // sign-in isn't set up, so reviews can't be written; published reviews still show
  const section = $('[data-reviews]');
  if (section && !$('[data-review-list] li', section)) {
    const sum = $('[data-review-sum]', section);
    if (sum && !sum.children.length) sum.innerHTML = '<p class="review-none">Bought this one? Tell other buyers how it fits and feels.</p>';
    section.hidden = false;
  }
  const write = $('[data-write-auth]');
  if (write) write.hidden = false;
  const box = $('[data-review-write]'), open = $('[data-write-open]'), form = $('form', box), slug = product.url.split('/').filter(Boolean).pop();
  const state = name => $$('[data-write-state]', box).forEach(el => { el.hidden = el.dataset.writeState !== name; });
  $('[data-write-sign-in]', box).href = root + 'account/?next=' + encodeURIComponent('jerseys/' + slug + '/');
  let done = false;

  async function check() {
    if (done) return;
    state('loading');
    try { state(await currentUser() ? 'form' : 'out'); } catch { state('failed'); }
  }
  function toggle(on) {
    box.hidden = !on;
    open.setAttribute('aria-expanded', on);
    if (on) check();
  }
  open.addEventListener('click', () => toggle(box.hidden));
  $('[data-write-retry]', box).addEventListener('click', check);
  $('[data-write-close]', box).addEventListener('click', () => { toggle(false); open.focus(); });
  if (location.hash === '#write-review') { toggle(true); $('[data-reviews]').scrollIntoView(); }

  const count = $('[data-count]', form), text = form.elements.review_text;
  form.addEventListener('input', e => { setError(form, e.target.name, ''); setError(form, 'form', ''); if (e.target === text) count.textContent = text.value.length > 2500 ? 3000 - text.value.length + ' characters left' : ''; });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const f = form.elements, score = k => Number(f[k].value) || undefined;
    if (!score('rating')) { setError(form, 'rating', 'Choose a rating from 1 to 5.'); return $('input[name=rating]', form).focus(); }
    const body = { product_slug: slug, product_id: product.productId, rating: score('rating'), fit_rating: score('fit_rating'), quality_rating: score('quality_rating'), review_title: f.review_title.value.trim(), review_text: text.value.trim(), purchased_size: f.purchased_size.value || undefined, display_consent: f.display_consent.checked };
    busy($('button[type=submit]', form), 'Sending…', async () => {
      try {
        const { review } = await api('/api/reviews', { method: 'POST', body });
        done = true;
        $('[data-write-verified]', box).hidden = !review.verified_purchase;
        $('[data-write-public]', box).textContent = body.display_consent ? 'We check every review before it goes on this page.' : 'We’ll keep it to ourselves, as you asked.';
        state('done');
        $('[data-write-state=done]', box).focus();
      } catch (err) {
        if (err.status === 401) return state('out');
        const wrong = Object.keys(err.fields || {}).filter(k => $('[data-error="' + k + '"]', form));
        wrong.forEach(k => setError(form, k, err.fields[k]));
        if (!wrong.length) setError(form, 'form', problem(err));
      }
    });
  });
}
