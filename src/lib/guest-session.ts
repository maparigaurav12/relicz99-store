'use client';

import { load, save } from '@/lib/storage';

const KEY = 'guest-session';
const ID = /^GS-[A-Z2-9]{12}$/;

function makeId() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return 'GS-' + [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
}

export function guestSessionId() {
  const existing = load<string>(KEY, '');
  if (typeof existing === 'string' && ID.test(existing)) return existing;
  const next = makeId();
  save(KEY, next);
  return next;
}

export function deviceType() {
  if (typeof navigator === 'undefined') return 'unknown';
  return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ? 'mobile' : 'desktop';
}

export function enquiryReferrer() {
  if (typeof document === 'undefined') return '';
  const ref = document.referrer || '';
  return /^https?:\/\/[^\s]+$/i.test(ref) ? ref.slice(0, 500) : '';
}

export function makeEnquiryIds(now = new Date()) {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(now)
    .replace(/-/g, '');
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const token = [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
  return { orderId: 'ORD-' + day + '-' + token.slice(0, 6), orderNumber: 'R99-' + token.slice(6) };
}
