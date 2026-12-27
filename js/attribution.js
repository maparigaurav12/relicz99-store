// Remembers who sent a visitor here, from links such as ?ref=ASHA10 (a friend) or ?creator=GOALGOA (a creator).
// The code goes into the WhatsApp order. It never promises or applies a reward by itself.
import { load, save } from './ui.js';
import { normaliseCode, isCode } from './coupons.js';

const DAYS = 30;
const PARAMS = { ref: 'referral', creator: 'creator' };

export function attribution(now = Date.now()) {
  const read = key => { const v = load(key, null); return v && isCode(v.code) && now - v.at < DAYS * 864e5 ? v.code : ''; };
  return { referral: read('referral'), creator: read('creator') };
}
export const forget = key => save(key, null);

// Reads the link once, then tidies the address so a visitor doesn't pass the code on by accident. Returns a promo code from ?code=, if any.
export function capture() {
  const url = new URL(location.href), q = url.searchParams;
  let promo = '';
  if (!['ref', 'creator', 'code'].some(k => q.has(k))) return promo;
  for (const [param, key] of Object.entries(PARAMS)) {
    const code = normaliseCode(q.get(param));
    if (isCode(code) && !(key === 'referral' && code === load('own-referral', ''))) save(key, { code, at: Date.now() }); // your own code doesn't count
  }
  const code = normaliseCode(q.get('code'));
  if (isCode(code)) promo = code;
  // A jersey opened from Matchday Specials: remember which campaign, team and code, because ?code= is tidied away below.
  const campaign = (q.get('campaign') || '').trim().toLowerCase();
  if (/^[a-z0-9][a-z0-9-]{0,80}$/.test(campaign)) {
    try { sessionStorage.setItem('r99-matchday', JSON.stringify({ campaign, team: (q.get('team') || '').trim().toLowerCase().slice(0, 60), code: isCode(code) ? code : '', path: url.pathname, at: Date.now() })); } catch {}
  }
  ['ref', 'creator', 'code'].forEach(k => q.delete(k));
  history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  return promo;
}
