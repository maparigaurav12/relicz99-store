// Start: npm start (reads .env when there is one).
import { createApp } from './app.mjs';
import { createFirebaseVerifier } from './auth.mjs';
import { readConfig } from './config.mjs';
import { createExeqraAdmin } from './exeqraAdmin.mjs';
import { serve } from './node.mjs';

try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
let settings;
try { settings = readConfig(); } catch (e) { console.error(e.message); process.exit(1); }

try { // EXEQRA sign-in tokens run out. Say when, so it isn't a surprise.
  const { exp } = JSON.parse(Buffer.from(settings.exeqra.token.split('.')[1], 'base64url'));
  if (exp) console[exp * 1000 < Date.now() + 2 * 864e5 ? 'warn' : 'log']('EXEQRA_API_TOKEN ' + (exp * 1000 < Date.now() ? 'expired' : 'expires') + ' on ' + new Date(exp * 1000).toISOString());
} catch {}

const app = createApp({ db: createExeqraAdmin(settings.exeqra), verify: createFirebaseVerifier(settings), settings });
const server = await serve(app, settings.port);
console.log('Relicz99 server is listening on port ' + server.address().port);
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { server.close(() => process.exit(0)); server.closeIdleConnections(); });
