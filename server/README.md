# Relicz99 server

A small server between the shop and EXEQRA's private data. It checks each shopper's Firebase sign-in, lets them reach only their own records, and keeps the EXEQRA token out of the browser. It needs Node 20.12 or newer and has no packages to install.

## Run it

1. Copy `.env.example` to `.env` and fill it in. On a host, set the same names in its settings instead.
2. `npm start`, then open `http://localhost:8787/api/health`. It answers `{"ok":true}`.
3. `npm test` runs the tests. They use made-up data and call nothing outside.

| Setting | What it is |
| --- | --- |
| `FIREBASE_PROJECT_ID` | Same as `auth.firebase.projectId` in `data/store.json`. No Firebase service account is needed. |
| `EXEQRA_BASE_URL` | EXEQRA's API address, without `/api`. |
| `EXEQRA_API_TOKEN` | A vendor token for the workspace. **EXEQRA sign-in tokens run out after 7 days**, and there is no permanent token for reading records yet. Replace it before then, or every shopper request fails. The server prints the date when it starts. |
| `EXEQRA_WORKSPACE_ID` | The workspace that holds the collections. |
| `ALLOWED_ORIGINS` | Sites that may call the server. Remove `http://localhost:*` in production. |

The rest are optional and explained in `.env.example`.

| Setting | What it is |
| --- | --- |
| `EXEQRA_ORDER_INGEST_TOKEN` | The Bearer token for the EXEQRA "Record WhatsApp Enquiry Order" workflow. Secret: keep it on the server or in Vercel's environment variables, never in browser code or `data/store.json`. Without it, enquiries aren't recorded and the shop still opens WhatsApp as usual. |
| `EXEQRA_WHATSAPP_WORKFLOW_URL` | Optional. Defaults to `https://api.exeqra.com/api/ingest/workflows/wka_ab3b957ff55ad217`. |

On Vercel, the same enquiry address is served by `api/whatsapp-enquiry.js`, so set `EXEQRA_ORDER_INGEST_TOKEN` (and optionally `EXEQRA_WHATSAPP_WORKFLOW_URL` or `ALLOWED_ORIGINS`) in the Vercel project's environment variables.

## Addresses

All except health and the WhatsApp enquiry need `Authorization: Bearer <Firebase ID token>`. Errors look like `{"error":{"code","message","fields"}}`.

| Address | What it does |
| --- | --- |
| `GET /api/health` | Says the server is up. |
| `POST /api/me/sync` | Makes the shopper's `users` record on first sign-in. Later it only fills empty fields and updates a verified email. It never changes `status`. |
| `GET /api/me/profile` | Their profile. |
| `PATCH /api/me/profile` | Changes `full_name`, `phone` or `default_shipping_address`. Anything else is ignored. |
| `GET /api/me/orders` | Their orders, newest first. Empty while EXEQRA has no `orders` collection. |
| `POST /api/whatsapp-enquiry` | Records a WhatsApp enquiry order in EXEQRA. No sign-in needed. The server checks the items, works out `line_total`, `subtotal`, `item_count`, `discount_amount` and `total_amount` again, fills in `order_id` (`ORD-YYYYMMDD-XXXXXX`), `order_number` (`R99-XXXXXX`) and `order_item_id` when missing, and forwards `{ "data": {...} }` with the ingest token. Answers `503` when `EXEQRA_ORDER_INGEST_TOKEN` isn't set and `502` when EXEQRA refuses. |
| `POST /api/reviews` | Saves a review as `PENDING`. `verified_purchase` is true only when EXEQRA has a `DELIVERED` order of theirs with that jersey. One review for each shopper and jersey. |

## EXEQRA collections

It uses `products`, `product_variants`, `product_reviews` and `review_media` as already designed, plus these private ones. Field names must match exactly.

- **`users`**: `user_id` (unique, the Firebase id), `full_name`, `email` (unique, not required, because phone shoppers have none), `phone`, `default_shipping_address`, `status`. Any status other than `ACTIVE` stops that shopper reading or editing their profile and writing reviews.
- **`orders`**: `order_id` (unique), `order_number`, `customer_id` (= `users.user_id`), `order_status` (`DELIVERED` counts as bought), `placed_at`, `total_amount`, `currency`.
- **`order_items`**: `order_item_id` (unique), `order_id`, `product_id`, `variant_id`, `product_name`, `size`, `quantity`. You can instead keep the same list as JSON text in `orders.items`.

## Good to know

- WhatsApp orders appear for a shopper only once someone, or a workflow, saves the order in EXEQRA with their `customer_id`.
- EXEQRA saves a whole record at a time. If staff edit a shopper's record in the same moment the shopper saves, the later save wins.
- Request limits (60 a minute for each shopper, 6 for reviews) are counted by each running copy.
- Photos in reviews are refused until `REVIEW_MEDIA_HOSTS` names where they're stored. The site has no photo upload yet.
- `src/app.mjs` is one function from a web `Request` to a `Response`. To use Vercel or Cloudflare instead of `src/index.mjs`, export that function from the host's own handler file. Cloudflare also needs its Node compatibility setting. Neither has been tried yet.
