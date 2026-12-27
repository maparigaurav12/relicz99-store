import { createApp } from '@/lib/api-app';
import { createFirebaseVerifier } from '@/lib/auth';
import { readConfig } from '@/lib/config';
import { createExeqraRecords } from '@/lib/exeqra-records';

const first = (...names: string[]) =>
  names.map((n) => process.env[n]).find((v) => typeof v === 'string' && v.trim())?.trim() || '';

function serverSettings() {
  const projectId = first(
    'FIREBASE_PROJECT_ID',
    'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
    'VITE_FIREBASE_PROJECT_ID',
    'PUBLIC_FIREBASE_PROJECT_ID',
  );
  return readConfig({
    ...process.env,
    FIREBASE_PROJECT_ID: projectId,
    EXEQRA_BASE_URL: process.env.EXEQRA_BASE_URL?.trim() || 'https://api.exeqra.com',
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS?.trim() || 'https://relicz99.com',
  });
}

let cached: ReturnType<typeof createApp> | undefined;

export function getServerApp() {
  if (!cached) {
    const settings = { ...serverSettings(), sameOrigin: true as const };
    const { baseUrl, ingestToken, collections } = settings.exeqra;
    cached = createApp({
      db: createExeqraRecords({ baseUrl, ingestToken, collections }),
      verify: createFirebaseVerifier({ projectId: settings.projectId }),
      settings,
    });
  }
  return cached;
}