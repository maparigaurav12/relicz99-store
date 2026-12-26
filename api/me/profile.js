// Vercel Serverless Function: GET and PATCH /api/me/profile. Same logic as the standalone server (server/src).
import { vercelHandler } from '../../server/src/vercel.mjs';
export default vercelHandler('/api/me/profile');
