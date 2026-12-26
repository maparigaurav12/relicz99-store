// Vercel Serverless Function: POST /api/me/sync. Same logic as the standalone server (server/src).
import { vercelHandler } from '../../server/src/vercel.mjs';
export default vercelHandler('/api/me/sync');
