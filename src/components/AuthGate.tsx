'use client';

import { useAuth } from '@/components/providers/AuthProvider';
import { authProblem, signInWithGoogle } from '@/lib/auth-client';
import type { ReactNode } from 'react';
import { useState } from 'react';

export function AuthGate({ children, fallback }: { children: ReactNode; fallback?: ReactNode }) {
  const { signedIn, loading, config } = useAuth();
  const [error, setError] = useState('');

  if (loading) {
    return (
      <div className="member" data-member-state="loading">
        <p>Checking your account…</p>
      </div>
    );
  }

  if (signedIn) return <>{children}</>;

  if (fallback) return <>{fallback}</>;

  return (
    <div className="member" data-member data-member-state="out">
      <h2>Sign in</h2>
      <p>{config?.enabled ? 'Sign in to see orders, save coupon codes and manage your profile.' : 'Accounts aren’t open on this deployment yet.'}</p>
      {config?.enabled ? (
        <>
          <button
            type="button"
            className="btn btn-gold"
            data-google
            onClick={async () => {
              setError('');
              try {
                await signInWithGoogle();
              } catch (e) {
                setError(authProblem(e as { code?: string }));
              }
            }}
          >
            Continue with Google
          </button>
          {error ? <p className="error" role="alert">{error}</p> : null}
        </>
      ) : null}
    </div>
  );
}