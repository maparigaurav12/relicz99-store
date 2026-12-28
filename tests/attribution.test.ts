import assert from 'node:assert/strict';
import test from 'node:test';
import {
  attribution,
  captureReferral,
  referralSyncBody,
  rememberOwnReferral,
  referredByCode,
} from '@/lib/attribution';
import { couponCanApply, sortCouponsForBag, type ShopCoupon } from '@/lib/coupons-client';

const store = new Map<string, string>();

function installBrowser(href: string) {
  store.clear();
  const url = new URL(href);
  const location = {
    get href() {
      return url.href;
    },
    get pathname() {
      return url.pathname;
    },
    get search() {
      return url.search;
    },
    get hash() {
      return url.hash;
    },
  };
  Object.defineProperty(globalThis, 'window', { value: globalThis, configurable: true });
  Object.defineProperty(globalThis, 'location', { value: location, configurable: true });
  Object.defineProperty(globalThis, 'history', {
    value: {
      state: null,
      replaceState(_state: unknown, _title: string, next: string) {
        const parsed = new URL(next, url.origin);
        url.pathname = parsed.pathname;
        url.search = parsed.search;
        url.hash = parsed.hash;
      },
    },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
    configurable: true,
  });
}

test('a referral link is saved, stripped from the address, and sent on the next sync', () => {
  installBrowser('https://relicz99.com/?ref=meera7qk');
  captureReferral();
  assert.equal(attribution().referral, 'MEERA7QK');
  assert.equal(location.search, '');
  assert.deepEqual(referralSyncBody(), { referred_by_code: 'MEERA7QK' });
});

test('a stored referral survives later pages and still goes out on sync', () => {
  installBrowser('https://relicz99.com/?ref=MEERA7QK');
  captureReferral();
  const kept = store.get('r99-referral');
  installBrowser('https://relicz99.com/account/');
  if (kept) store.set('r99-referral', kept);
  assert.equal(referredByCode(), 'MEERA7QK');
  assert.deepEqual(referralSyncBody(), { referred_by_code: 'MEERA7QK' });
});

test('opening your own referral link is not treated as being referred', () => {
  installBrowser('https://relicz99.com/account/');
  rememberOwnReferral('ASHA12');
  const own = store.get('r99-own-referral');
  installBrowser('https://relicz99.com/?ref=ASHA12');
  if (own) store.set('r99-own-referral', own);
  captureReferral();
  assert.equal(attribution().referral, '');
  assert.deepEqual(referralSyncBody(), {});
});

test('an expired referral is ignored', () => {
  installBrowser('https://relicz99.com/jerseys/');
  store.set('r99-referral', JSON.stringify({ code: 'MEERA7QK', at: Date.now() - 31 * 864e5 }));
  assert.equal(referredByCode(), '');
  assert.deepEqual(referralSyncBody(), {});
});

const who = { signedIn: true, userId: 'uid-asha' };
const jersey = { id: 1, productId: 'R99-P001', slug: 'chelsea-home-26-27', category: 'Football', size: 'M', price: 1199, quantity: 1 };
const coupons: ShopCoupon[] = [
  { code: 'ARSENAL15', type: 'percent', value: 15, productIds: ['R99-P099'], matchday: true },
  { code: 'WELCOME5', type: 'percent', value: 5 },
  { code: 'CITY15', type: 'percent', value: 15, productIds: ['R99-P088'], matchday: true },
];

test('usable coupons are listed before ones that do not cover the bag', () => {
  assert.equal(couponCanApply(coupons[1], [jersey], who), true);
  assert.equal(couponCanApply(coupons[0], [jersey], who), false);
  assert.deepEqual(
    sortCouponsForBag(coupons, [jersey], who).map((c) => c.code),
    ['WELCOME5', 'ARSENAL15', 'CITY15'],
  );
});
