'use client';

import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { load, save } from '@/lib/storage';
import {
  getAuth,
  GoogleAuthProvider,
  isSignInWithEmailLink,
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithEmailLink,
  signInWithPhoneNumber,
  signInWithPopup,
  sendSignInLinkToEmail,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';

export type AuthConfig = {
  enabled: boolean;
  apiBaseUrl?: string;
  firebase?: { apiKey: string; authDomain: string; projectId: string; appId: string };
};

let configPromise: Promise<AuthConfig | null> | undefined;
let app: FirebaseApp | undefined;

export function fetchAuthConfig(): Promise<AuthConfig | null> {
  configPromise ||= fetch('/api/auth-config', { credentials: 'omit', signal: AbortSignal.timeout(10000) })
    .then((r) => (r.ok ? r.json() : null))
    .then((data: AuthConfig | null) => (data?.enabled && data.firebase?.apiKey ? data : null))
    .catch(() => null);
  return configPromise;
}

async function firebaseApp() {
  const cfg = await fetchAuthConfig();
  if (!cfg?.firebase) throw Object.assign(new Error('Sign-in isn’t set up.'), { code: 'auth/not-configured' });
  if (!app) {
    app = getApps()[0] ?? initializeApp(cfg.firebase);
  }
  return { auth: getAuth(app), cfg };
}

export function subscribeAuth(run: (user: User | null) => void) {
  let unsub = () => {};
  firebaseApp()
    .then(({ auth }) => {
      unsub = onAuthStateChanged(auth, run);
    })
    .catch(() => run(null));
  return () => unsub();
}

export async function currentAuthUser() {
  const { auth } = await firebaseApp();
  return auth.currentUser;
}

export async function signInWithGoogle() {
  const { auth } = await firebaseApp();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await signInWithPopup(auth, provider);
}

export async function signOutUser() {
  const { auth } = await firebaseApp();
  await firebaseSignOut(auth);
}

export async function authApi(path: string, { method = 'GET', body }: { method?: string; body?: unknown } = {}) {
  const user = await currentAuthUser();
  if (!user) throw new Error('Sign in again to continue.');
  const cfg = await fetchAuthConfig();
  const base = cfg?.apiBaseUrl?.replace(/\/+$/, '') || '';
  const ask = async (fresh: boolean) =>
    fetch(base + path, {
      method,
      credentials: 'omit',
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: 'Bearer ' + (await user.getIdToken(fresh)),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  let res = await ask(false);
  if (res.status === 401) res = await ask(true);
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    const err = data?.error;
    throw Object.assign(new Error(err?.message || 'Request failed'), { status: res.status, code: err?.code });
  }
  return data;
}

export function authProblem(e: { code?: string; message?: string }) {
  const map: Record<string, string> = {
    'auth/popup-closed-by-user': '',
    'auth/cancelled-popup-request': '',
    'auth/user-cancelled': '',
    'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site, or use an email link.',
    'auth/operation-not-supported-in-this-environment':
      'Google sign-in doesn’t work in this browser. Open the site in Chrome or Safari, or use an email link.',
    'auth/web-storage-unsupported':
      'Your browser is blocking storage, which sign-in needs. Turn off private browsing and try again.',
    'auth/network-request-failed': 'We couldn’t connect. Check your internet and try again.',
    'auth/invalid-email': 'That email doesn’t match the one the link was sent to.',
    'auth/invalid-action-code': 'This link has expired or was already used. Send yourself a new one.',
    'auth/expired-action-code': 'This link has expired. Send yourself a new one.',
    'auth/invalid-phone-number': 'Check the phone number and try again.',
    'auth/invalid-verification-code': 'That code isn’t right. Check the SMS and try again.',
    'auth/missing-verification-code': 'Enter the 6-digit code.',
    'auth/code-expired': 'That code has expired. Send a new one.',
    'auth/too-many-requests': 'Too many tries. Wait a while, or sign in another way.',
    'auth/quota-exceeded': 'We can’t send any more right now. Try again later, or sign in another way.',
    'auth/user-disabled': 'This account is turned off. Message us on WhatsApp for help.',
    'auth/account-exists-with-different-credential':
      'You’ve signed in with this email another way before. Use that way again.',
  };
  return map[e?.code || ''] ?? e?.message ?? 'That didn’t work. Try again, or sign in another way.';
}

const SIGN_IN_EMAIL_KEY = 'signInEmail';

export async function sendSignInEmail(email: string, next?: string) {
  const { auth } = await firebaseApp();
  const url = new URL(location.pathname, location.origin);
  if (next) url.searchParams.set('next', next);
  await sendSignInLinkToEmail(auth, email, { url: url.href, handleCodeInApp: true });
  save(SIGN_IN_EMAIL_KEY, email);
}

export function storedSignInEmail() {
  const v = load<string>(SIGN_IN_EMAIL_KEY, '');
  return typeof v === 'string' ? v : '';
}

export async function isEmailSignInLink() {
  const { auth } = await firebaseApp();
  return isSignInWithEmailLink(auth, location.href);
}

export async function completeEmailSignIn(email: string) {
  const { auth } = await firebaseApp();
  await signInWithEmailLink(auth, email, location.href);
  save(SIGN_IN_EMAIL_KEY, '');
}

export function phoneNumber(value: string) {
  const v = value.trim();
  const digits = v.replace(/\D/g, '');
  if (!/^\+?[\d\s().-]+$/.test(v)) return '';
  const local = v.startsWith('+')
    ? /^91\d{10}$/.test(digits)
      ? digits.slice(2)
      : ''
    : digits.replace(/^(?:0|91)(?=\d{10}$)/, '');
  if (/^[6-9]\d{9}$/.test(local)) return '+91' + local;
  return v.startsWith('+') && !digits.startsWith('91') && /^[1-9]\d{7,14}$/.test(digits) ? '+' + digits : '';
}

export function showPhone(v: string) {
  return /^\+91\d{10}$/.test(v) ? v.slice(3, 8) + ' ' + v.slice(8) : v;
}

export function fullPhone(v: string) {
  return /^\+91\d{10}$/.test(v) ? '+91 ' + showPhone(v) : v;
}

let recaptcha: RecaptchaVerifier | undefined;

export async function sendPhoneCode(number: string, mount: HTMLElement) {
  const { auth } = await firebaseApp();
  recaptcha?.clear();
  mount.replaceChildren();
  const spot = document.createElement('div');
  mount.appendChild(spot);
  recaptcha = new RecaptchaVerifier(auth, spot, { size: 'invisible' });
  const sent = await signInWithPhoneNumber(auth, number, recaptcha);
  return (code: string) => sent.confirm(code);
}

type PhoneConfirm = (code: string) => Promise<unknown>;