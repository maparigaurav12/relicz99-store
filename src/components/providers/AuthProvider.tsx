'use client';

import { authApi, fetchAuthConfig, subscribeAuth, type AuthConfig } from '@/lib/auth-client';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { User } from 'firebase/auth';

type AuthContextValue = {
  user: User | null;
  uid: string;
  signedIn: boolean;
  config: AuthConfig | null;
  loading: boolean;
  syncProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchAuthConfig().then((c) => {
      if (active) setConfig(c);
    });
    const unsub = subscribeAuth((u) => {
      if (!active) return;
      setUser(u);
      setLoading(false);
      if (u) {
        authApi('/api/me/sync', { method: 'POST', body: {} }).catch(() => {});
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const value = useMemo(
    () => ({
      user,
      uid: user?.uid || '',
      signedIn: Boolean(user?.uid),
      config,
      loading,
      syncProfile: async () => {
        if (user) await authApi('/api/me/sync', { method: 'POST', body: {} });
      },
    }),
    [user, config, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth requires AuthProvider');
  return ctx;
}