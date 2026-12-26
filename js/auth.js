// Sign-in with Firebase, and calls to the Relicz99 server.
// The settings come from data/store.json when the build put them on the page. When it didn't, they come from GET /api/auth-config,
// which reads the public Firebase Web config from the deployment's environment variables.
// The settings come from the page the build made, never from the address bar.
import { load, save } from './ui.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';
const baked = JSON.parse(document.getElementById('auth')?.textContent || 'null');
const usable = c => Boolean(c?.firebase?.apiKey && c.firebase.projectId && c.firebase.appId);
let config = usable(baked) ? baked : null, asking;

// The sign-in settings, or null when sign-in isn't set up. Asked once per page and kept in memory.
export function authSettings() {
  if (config) return Promise.resolve(config);
  asking ||= (async () => {
    try {
      const root = document.documentElement.dataset.root || './';
      const res = await fetch(new URL(root + 'api/auth-config', location.href), { credentials: 'omit', signal: AbortSignal.timeout(10000) });
      const data = res.ok ? await res.json().catch(() => null) : null;
      if (data?.enabled === true && usable(data)) config = { apiBaseUrl: typeof data.apiBaseUrl === 'string' ? data.apiBaseUrl.replace(/\/+$/, '') : '', firebase: { apiKey: data.firebase.apiKey, authDomain: data.firebase.authDomain || data.firebase.projectId + '.firebaseapp.com', projectId: data.firebase.projectId, appId: data.firebase.appId } };
    } catch {} // no /api/auth-config here (a plain static server), or offline: sign-in stays off
    return config;
  })();
  return asking;
}
export const authEnabled = async () => Boolean(await authSettings());

let ready;
function firebase() {
  ready ||= Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js')]).then(async ([app, sdk]) => {
    const settings = await authSettings();
    if (!settings) throw Object.assign(new Error('Sign-in isn’t set up.'), { code: 'auth/not-configured' });
    const auth = sdk.getAuth(app.initializeApp(settings.firebase));
    auth.useDeviceLanguage();
    await auth.authStateReady();
    return { sdk, auth };
  }).catch(e => { ready = undefined; throw e; });
  return ready;
}
export const currentUser = async () => (await firebase()).auth.currentUser;
export const onUser = async run => { const { sdk, auth } = await firebase(); return sdk.onAuthStateChanged(auth, run); };
export const signOut = async () => { const { sdk, auth } = await firebase(); await sdk.signOut(auth); };

/* Google. Load Firebase before the button is pressed, or browsers may block the window. */
export async function withGoogle() {
  const { sdk, auth } = await firebase(), google = new sdk.GoogleAuthProvider();
  google.setCustomParameters({ prompt: 'select_account' });
  await sdk.signInWithPopup(auth, google);
}

/* Email link. The address is remembered here, because the link opens in a new tab. */
const EMAIL = 'signInEmail';
export async function sendLink(email, next) {
  const { sdk, auth } = await firebase(), url = new URL(location.pathname, location.origin);
  if (next) url.searchParams.set('next', next);
  await sdk.sendSignInLinkToEmail(auth, email, { url: url.href, handleCodeInApp: true });
  save(EMAIL, email);
}
export const linkEmail = () => { const v = load(EMAIL, ''); return typeof v === 'string' ? v : ''; };
export const cameFromLink = async () => { const { sdk, auth } = await firebase(); return sdk.isSignInWithEmailLink(auth, location.href); };
export async function finishLink(email) {
  const { sdk, auth } = await firebase();
  await sdk.signInWithEmailLink(auth, email, location.href);
  save(EMAIL, '');
}

/* Phone code */
let robotCheck;
export async function sendCode(number, box) {
  const { sdk, auth } = await firebase(), spot = document.createElement('div');
  robotCheck?.clear();
  box.replaceChildren(spot);
  robotCheck = new sdk.RecaptchaVerifier(auth, spot, { size: 'invisible' });
  const sent = await sdk.signInWithPhoneNumber(auth, number, robotCheck);
  return code => sent.confirm(code);
}
// Typed any usual way to +919876543210. Other countries start with +. Returns '' when it isn't a number. The server checks again.
export function phoneNumber(value) {
  const v = value.trim(), digits = v.replace(/\D/g, '');
  if (!/^\+?[\d\s().-]+$/.test(v)) return '';
  const local = v.startsWith('+') ? (/^91\d{10}$/.test(digits) ? digits.slice(2) : '') : digits.replace(/^(?:0|91)(?=\d{10}$)/, '');
  if (/^[6-9]\d{9}$/.test(local)) return '+91' + local;
  return v.startsWith('+') && !digits.startsWith('91') && /^[1-9]\d{7,14}$/.test(digits) ? '+' + digits : '';
}
export const showPhone = v => /^\+91\d{10}$/.test(v) ? v.slice(3, 8) + ' ' + v.slice(8) : v;
export const fullPhone = v => /^\+91\d{10}$/.test(v) ? '+91 ' + showPhone(v) : v;

/* What went wrong, in words a shopper can act on. An empty answer means they closed the window themselves. */
export function problem(e) {
  if (e instanceof ApiError) return e.message;
  return {
    'auth/popup-closed-by-user': '', 'auth/cancelled-popup-request': '', 'auth/user-cancelled': '',
    'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site, or use an email link.',
    'auth/operation-not-supported-in-this-environment': 'Google sign-in doesn’t work in this browser. Open the site in Chrome or Safari, or use an email link.',
    'auth/web-storage-unsupported': 'Your browser is blocking storage, which sign-in needs. Turn off private browsing and try again.',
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
    'auth/account-exists-with-different-credential': 'You’ve signed in with this email another way before. Use that way again.'
  }[e?.code] ?? 'That didn’t work. Try again, or sign in another way.';
}

/* The Relicz99 server */
export class ApiError extends Error { constructor(status, { code = '', message, fields = {} } = {}) { super(message || 'Our store server isn’t answering. Try again in a minute.'); Object.assign(this, { status, code, fields }); } }
export async function api(path, { method = 'GET', body } = {}) {
  const user = await currentUser();
  if (!user) throw new ApiError(401, { code: 'sign_in', message: 'Sign in again to continue.' });
  // An empty apiBaseUrl means the API is served from this site itself (Vercel Functions under /api/).
  const base = (await authSettings())?.apiBaseUrl || '';
  const ask = async fresh => fetch(base + path, { method, credentials: 'omit', signal: AbortSignal.timeout(15000), headers: { Authorization: 'Bearer ' + await user.getIdToken(fresh), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
  let res, data;
  try {
    res = await ask(false);
    if (res.status === 401) res = await ask(true); // the token may have just run out
    data = await res.json().catch(() => null);
  } catch { throw new ApiError(0, { message: 'We couldn’t reach the store server. Check your internet and try again.' }); }
  if (!res.ok || !data) throw new ApiError(res.status, data?.error);
  return data;
}

// A button that's working: says so and ignores more presses until it's done.
export async function busy(button, label, work) {
  if (button.getAttribute('aria-disabled') === 'true') return;
  const words = button.querySelector('[data-label]') || button, before = words.textContent;
  button.setAttribute('aria-disabled', 'true');
  words.textContent = label;
  try { return await work(); } finally { button.removeAttribute('aria-disabled'); words.textContent = before; }
}
