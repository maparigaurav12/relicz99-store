import assert from 'node:assert/strict';
import test from 'node:test';
import {
  jerseysListingWarmPath,
  pageKey,
  registerPageTransition,
  transitionTarget,
  transitionTo,
} from '@/lib/page-transition';

const here = 'https://relicz99.com/jerseys/';

test('pageKey keeps collection slugs as separate pages', () => {
  assert.equal(pageKey('/collections', ''), '/collections');
  assert.equal(pageKey('/collections/', 'slug=retro'), '/collections?slug=retro');
  assert.equal(pageKey('/collections', new URLSearchParams('slug=retro')), '/collections?slug=retro');
  assert.equal(pageKey('/jerseys/', 'sport=cricket'), '/jerseys');
  assert.equal(pageKey('/', ''), '/');
});

test('page transitions apply only when moving to another storefront page', () => {
  assert.equal(transitionTarget('/football/', here), '/football/');
  assert.equal(transitionTarget('/help/#sizing', here), '/help/#sizing');
  assert.equal(transitionTarget('/collections/?slug=retro', here), '/collections/?slug=retro');
  assert.equal(transitionTarget('/collections/?slug=retro', 'https://relicz99.com/collections/'), '/collections/?slug=retro');
  assert.equal(transitionTarget('/collections/?slug=retro', 'https://relicz99.com/collections/?slug=retro'), null);
  assert.equal(transitionTarget('/jerseys/?sport=cricket', here), null);
  assert.equal(transitionTarget('/jerseys', here), null);
  assert.equal(transitionTarget('#main', here), null);
  assert.equal(transitionTarget('https://wa.me/910000000000', here), null);
  assert.equal(transitionTarget('mailto:shop@example.com', here), null);
  assert.equal(transitionTarget('/admin/', here), null);
  assert.equal(transitionTarget('/assets/share.jpg', here), null);
});

test('jerseysListingWarmPath matches the catalog listing route only', () => {
  assert.equal(jerseysListingWarmPath('/jerseys'), true);
  assert.equal(jerseysListingWarmPath('/jerseys/'), true);
  assert.equal(jerseysListingWarmPath('/football'), false);
  assert.equal(jerseysListingWarmPath('/jerseys/foo'), false);
});

test('transitionTo falls back to a plain push when no transition runs', () => {
  const pushed: string[] = [];
  transitionTo('/help/', (h) => pushed.push(h));
  const off = registerPageTransition(() => true);
  transitionTo('/account/', (h) => pushed.push(h));
  off();
  transitionTo('/', (h) => pushed.push(h));
  assert.deepEqual(pushed, ['/help/', '/']);
});
