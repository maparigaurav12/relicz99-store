// Everything the server needs from its environment, checked once at start.
const list = v => (v || '').split(',').map(s => s.trim()).filter(Boolean);
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/;

export function readConfig(env = process.env) {
  const missing = ['FIREBASE_PROJECT_ID', 'EXEQRA_BASE_URL', 'EXEQRA_API_TOKEN', 'EXEQRA_WORKSPACE_ID', 'ALLOWED_ORIGINS'].filter(k => !env[k]?.trim());
  if (missing.length) throw new Error('Missing settings: ' + missing.join(', ') + '. See .env.example.');
  const baseUrl = env.EXEQRA_BASE_URL.trim().replace(/\/+$/, '').replace(/\/api$/i, '').replace(/\/+$/, ''), allowedOrigins = list(env.ALLOWED_ORIGINS);
  if (!/^https:\/\/[^/\s]/.test(baseUrl) && !LOCAL.test(baseUrl)) throw new Error('EXEQRA_BASE_URL must start with https://');
  for (const o of allowedOrigins) if (!/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o) && !/^http:\/\/(localhost|127\.0\.0\.1):\*$/.test(o)) throw new Error('ALLOWED_ORIGINS: "' + o + '" must be an origin such as https://example.com, with no path. Only localhost can use :*');
  return {
    port: Number(env.PORT) || 8787,
    projectId: env.FIREBASE_PROJECT_ID.trim(),
    allowedOrigins,
    exeqra: {
      baseUrl,
      token: env.EXEQRA_API_TOKEN.trim(),
      workspaceId: env.EXEQRA_WORKSPACE_ID.trim(),
      usersIngestUrl: env.EXEQRA_USERS_INGEST_URL?.trim() || 'https://api.exeqra.com/api/ingest/collections/ck_6eb168cf05cdbb27',
      // Temporary fallback requested by owner; regenerate & move to EXEQRA_USERS_INGEST_TOKEN env var
      usersIngestToken: env.EXEQRA_USERS_INGEST_TOKEN?.trim() || env.EXEQRA_USERS_INGESTION_TOKEN?.trim() || 'col_47fc25e4f2dbae7e13782ebcfd90334a77b5b06367473c81bcfed93ae719dc1c',
      collections: {
        users: env.EXEQRA_USERS_COLLECTION || 'cmy4rvhm500bgqp07qku6jauo',
        ledger: env.EXEQRA_LEDGER_COLLECTION || 'cmy4ryatf00c4qp07lbneitxc',
        orders: env.EXEQRA_ORDERS_COLLECTION || 'cmy4e8iy200b7on07yx9ux0ni',
        orderItems: env.EXEQRA_ORDER_ITEMS_COLLECTION || 'cmy4eayoq00cdon07vqd9gg8g',
        products: env.EXEQRA_PRODUCTS_COLLECTION || 'products',
        variants: env.EXEQRA_VARIANTS_COLLECTION || 'product_variants',
        reviews: env.EXEQRA_REVIEWS_COLLECTION || 'product_reviews',
        reviewMedia: env.EXEQRA_REVIEW_MEDIA_COLLECTION || 'review_media'
      }
    },
    enquiry: { EXEQRA_ORDER_INGEST_TOKEN: env.EXEQRA_ORDER_INGEST_TOKEN || env.EXEQRA_ORDER_INGESTION_TOKEN || '', EXEQRA_WHATSAPP_WORKFLOW_URL: env.EXEQRA_WHATSAPP_WORKFLOW_URL || env.EXEQRA_ORDER_INGESTION_URL || '' },
    reviews: { source: env.REVIEW_SOURCE?.trim() || '', mediaHosts: list(env.REVIEW_MEDIA_HOSTS).map(h => h.toLowerCase()) }
  };
}
