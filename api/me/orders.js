// Vercel Serverless Function: GET /api/me/orders. Same logic as the standalone server (server/src).
import { vercelHandler } from '../../server/src/vercel.mjs';
export default vercelHandler('/api/me/orders');
