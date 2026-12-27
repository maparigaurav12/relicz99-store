// Vercel Serverless Function: GET /api/me. Same profile answer as GET /api/me/profile, including role.
import { vercelHandler } from '../../server/src/vercel.mjs';
export default vercelHandler('/api/me');
