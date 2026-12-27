'use client';

import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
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
  };
  return map[e?.code || ''] ?? e?.message ?? 'That didn’t work. Try again, or sign in another way.';
}