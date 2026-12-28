const list = (v: string | undefined) => (v || '').split(',').map((s) => s.trim()).filter(Boolean);
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/;

export type AppSettings = ReturnType<typeof readConfig>;

export function readConfig(env: Record<string, string | undefined> = process.env) {
  const missing = ['FIREBASE_PROJECT_ID', 'EXEQRA_BASE_URL', 'ALLOWED_ORIGINS'].filter((k) => !env[k]?.trim());
  if (missing.length) {
    throw new Error('Missing settings: ' + missing.join(', ') + '. See .env.example.');
  }
  const baseUrl = env.EXEQRA_BASE_URL!.trim()
    .replace(/\/+$/, '')
    .replace(/\/api$/i, '')
    .replace(/\/+$/, '');
  const allowedOrigins = list(env.ALLOWED_ORIGINS);
  if (!/^https:\/\/[^/\s]/.test(baseUrl) && !LOCAL.test(baseUrl)) {
    throw new Error('EXEQRA_BASE_URL must start with https://');
  }
  for (const o of allowedOrigins) {
    if (
      !/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o) &&
      !/^http:\/\/(localhost|127\.0\.0\.1):\*$/.test(o)
    ) {
      throw new Error(
        'ALLOWED_ORIGINS: "' + o + '" must be an origin such as https://example.com, with no path. Only localhost can use :*',
      );
    }
  }
  const ingestToken = env.EXEQRA_INGEST_TOKEN?.trim() || '';
  return {
    port: Number(env.PORT) || 8787,
    projectId: env.FIREBASE_PROJECT_ID!.trim(),
    allowedOrigins,
    sameOrigin: false,
    exeqra: {
      baseUrl,
      ingestToken,
      collections: {
        users: env.EXEQRA_USERS_COLLECTION || 'cmy4rvhm500bgqp07qku6jauo',
        ledger: env.EXEQRA_LEDGER_COLLECTION || 'cmy4ryatf00c4qp07lbneitxc',
        orders: env.EXEQRA_ORDERS_COLLECTION || 'cmy4e8iy200b7on07yx9ux0ni',
        orderItems: env.EXEQRA_ORDER_ITEMS_COLLECTION || 'cmy4eayoq00cdon07vqd9gg8g',
        products: env.EXEQRA_PRODUCTS_COLLECTION || 'cmy4alygq004mqo07102qdgv2',
        variants: env.EXEQRA_VARIANTS_COLLECTION || 'cmy4db3660087on07hku1iv39',
        creators: env.EXEQRA_CREATORS_COLLECTION || 'cmy4h0vk4002jqp07flvtpdex',
        productMedia: env.EXEQRA_PRODUCT_MEDIA_COLLECTION || 'cmy4deegp0095on0744akvt7o',
        coupons: env.EXEQRA_COUPONS_COLLECTION || 'cmy4h35jz003fqp073oemhzis',
        matchdayCampaigns: env.EXEQRA_MATCHDAY_CAMPAIGNS_COLLECTION || 'cmy5mok1q00hoqp07rxv57pp0',
        matchdayProducts: env.EXEQRA_MATCHDAY_PRODUCTS_COLLECTION || 'cmy6785kr00l2qp07kh27x3tk',
        reviews: env.EXEQRA_REVIEWS_COLLECTION || 'product_reviews',
        reviewMedia: env.EXEQRA_REVIEW_MEDIA_COLLECTION || 'review_media',
      },
    },
    enquiry: {
      EXEQRA_ORDER_INGEST_TOKEN: env.EXEQRA_ORDER_INGEST_TOKEN || env.EXEQRA_ORDER_INGESTION_TOKEN || '',
      EXEQRA_WHATSAPP_WORKFLOW_URL: env.EXEQRA_WHATSAPP_WORKFLOW_URL || env.EXEQRA_ORDER_INGESTION_URL || '',
    },
    reviews: {
      source: env.REVIEW_SOURCE?.trim() || '',
      mediaHosts: list(env.REVIEW_MEDIA_HOSTS).map((h) => h.toLowerCase()),
    },
  };
}