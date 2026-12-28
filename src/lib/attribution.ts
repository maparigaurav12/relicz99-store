import { isCode, normaliseCode } from '@/lib/coupons-client';
import { load, save } from '@/lib/storage';

const DAYS = 30;
const REFERRAL_KEY = 'referral';
const OWN_KEY = 'own-referral';

type SavedCode = { code: string; at: number };

function readSaved(key: string, now = Date.now()) {
  const v = load<SavedCode | null>(key, null);
  return v && isCode(v.code) && now - v.at < DAYS * 864e5 ? v.code : '';
}

export function attribution(now = Date.now()) {
  return { referral: readSaved(REFERRAL_KEY, now) };
}

export function forgetReferral() {
  save(REFERRAL_KEY, null);
}

export function rememberOwnReferral(code: string) {
  const own = normaliseCode(code);
  if (!isCode(own)) return;
  save(OWN_KEY, own);
  if (attribution().referral === own) forgetReferral();
}

export function referredByCode() {
  const code = attribution().referral;
  const own = normaliseCode(load(OWN_KEY, ''));
  return code && code !== own ? code : '';
}

export function referralSyncBody() {
  captureReferral();
  const referred = referredByCode();
  return referred ? { referred_by_code: referred } : {};
}

export function captureReferral() {
  if (typeof window === 'undefined') return;
  const url = new URL(location.href);
  if (!url.searchParams.has('ref')) return;
  const code = normaliseCode(url.searchParams.get('ref'));
  const own = normaliseCode(load(OWN_KEY, ''));
  if (isCode(code) && code !== own) save(REFERRAL_KEY, { code, at: Date.now() });
  url.searchParams.delete('ref');
  history.replaceState(history.state, '', url.pathname + url.search + url.hash);
}
