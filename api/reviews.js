// Vercel Serverless Function: POST /api/reviews, the address js/review.js sends reviews to. Same logic as the standalone server.
import { vercelHandler } from '../server/src/vercel.mjs';
export default vercelHandler('/api/reviews');
