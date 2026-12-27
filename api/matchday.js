// Vercel Serverless Function: GET /api/matchday. Matchday Specials campaigns with statuses worked out from the server clock.
// The EXEQRA "Matchday Campaigns" public view key comes from EXEQRA_MATCHDAY_VIEW. No packages needed, and no sign-in settings required.
import { matchdayResponse } from '../server/src/matchday.mjs';

export function GET(request) { return matchdayResponse(request); }

async function toRequest(req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : String(v));
  return new Request(proto + '://' + host + req.url, { method: req.method, headers });
}

export default async function handler(req, res) {
  const request = req instanceof Request ? req : await toRequest(req);
  const answer = await matchdayResponse(request);
  if (req instanceof Request || !res) return answer;
  res.statusCode = answer.status;
  answer.headers.forEach((value, key) => res.setHeader(key, value));
  res.end(Buffer.from(await answer.arrayBuffer()));
}
