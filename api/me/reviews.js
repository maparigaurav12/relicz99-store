// Vercel Serverless Function: POST /api/me/reviews. The server routes reviews at /api/reviews (the address js/review.js calls), so the address is rewritten to it.
import { vercelHandler } from '../../server/src/vercel.mjs';
export default vercelHandler('/api/reviews');
