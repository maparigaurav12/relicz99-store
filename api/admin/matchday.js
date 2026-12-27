// Vercel Serverless Function: GET, POST, PUT/PATCH /api/admin/matchday. Admin-only Matchday Campaigns management.
// Writes use EXEQRA_COUPONS_INGEST_TOKEN, EXEQRA_MATCHDAY_CAMPAIGNS_INGEST_TOKEN and EXEQRA_MATCHDAY_PRODUCTS_INGEST_TOKEN from the environment.
import { vercelHandler } from '../../server/src/vercel.mjs';
export default vercelHandler('/api/admin/matchday');
