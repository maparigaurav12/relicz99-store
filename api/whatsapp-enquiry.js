// Vercel Serverless Function: POST /api/whatsapp-enquiry.
// Same logic as the standalone server. The EXEQRA ingest token comes from the Vercel environment (EXEQRA_ORDER_INGEST_TOKEN) and never reaches the browser.
import { recordEnquiry } from '../server/src/routes/enquiries.mjs';

// Web signature (Request -> Response), used when the function is called with a Request.
export function POST(request) { return recordEnquiry(request, { checkOrigin: true }); }
export function OPTIONS(request) { return recordEnquiry(request, { checkOrigin: true }); }

async function toRequest(req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : String(v));
  let body;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    if (req.body !== undefined && req.body !== null) body = typeof req.body === 'string' || Buffer.isBuffer(req.body) ? req.body : JSON.stringify(req.body);
    else { const chunks = []; for await (const c of req) chunks.push(c); body = Buffer.concat(chunks); }
    if (body.length === 0) body = undefined;
  }
  return new Request(proto + '://' + host + req.url, { method: req.method, headers, body });
}

// Node signature (req, res), which Vercel uses by default.
export default async function handler(req, res) {
  const request = req instanceof Request ? req : await toRequest(req);
  const answer = await recordEnquiry(request, { checkOrigin: true });
  if (req instanceof Request || !res) return answer;
  res.statusCode = answer.status;
  answer.headers.forEach((value, key) => res.setHeader(key, value));
  res.end(Buffer.from(await answer.arrayBuffer()));
}
