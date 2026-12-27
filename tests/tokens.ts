// Makes Firebase-style ID tokens signed with a throwaway key, and serves the matching public key the way Google does. For tests only.
import { generateKeyPairSync, sign } from 'node:crypto';

export const PROJECT = 'relicz99-test';

export function createTokens({ kid = 'test-key' } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const keyRequests: string[] = [];
  return {
    keyRequests,
    mint(claims: Record<string, unknown> = {}, header: Record<string, unknown> = {}) {
      const t = Math.floor(Date.now() / 1000);
      const head =
        part({ alg: 'RS256', kid, typ: 'JWT', ...header }) +
        '.' +
        part({
          iss: 'https://securetoken.google.com/' + PROJECT,
          aud: PROJECT,
          auth_time: t - 5,
          iat: t - 5,
          exp: t + 3600,
          sub: 'uid-asha',
          ...claims,
        });
      return head + '.' + sign('RSA-SHA256', Buffer.from(head), privateKey).toString('base64url');
    },
    fetchKeys: async (url: string | URL | Request) => {
      keyRequests.push(String(url));
      return Response.json(
        {
          keys: [
            { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' },
          ],
        },
        { headers: { 'cache-control': 'public, max-age=3600' } },
      );
    },
  };
}