const pick = (env: NodeJS.ProcessEnv, name: string) => {
  for (const prefix of ['', 'NEXT_PUBLIC_', 'VITE_', 'PUBLIC_']) {
    const v = env[prefix + name];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
};

export function authConfig(env: NodeJS.ProcessEnv = process.env) {
  const apiKey = pick(env, 'FIREBASE_API_KEY');
  const projectId = pick(env, 'FIREBASE_PROJECT_ID');
  const appId = pick(env, 'FIREBASE_APP_ID');
  const authDomain = pick(env, 'FIREBASE_AUTH_DOMAIN') || (projectId ? projectId + '.firebaseapp.com' : '');
  if (!apiKey || !projectId || !appId) return { enabled: false, provider: 'firebase' as const };
  return {
    enabled: true,
    provider: 'firebase' as const,
    apiBaseUrl: (env.AUTH_API_BASE_URL || '').trim().replace(/\/+$/, ''),
    firebase: { apiKey, authDomain, projectId, appId },
  };
}