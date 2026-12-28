# Relicz99 store

Next.js (App Router) shop for [relicz99.com](https://relicz99.com/). Jerseys, prices and collections load from EXEQRA public views. Orders start on WhatsApp (+91 70570 59903). Sign-in uses Firebase Google auth; profiles, wallet credit and reviews use EXEQRA Records API routes under `src/app/api/`.

## Develop

1. Copy `.env.example` to `.env.local` and fill in values (never commit `.env.local`).
2. `npm install`
3. `npm run dev` — open http://localhost:3000/

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Local development |
| `npm run build` | Production build |
| `npm start` | Run production server |
| `npm test` | Node test runner (API + listing query) |
| `npm run typecheck` | `tsc --noEmit` |

## Configuration

- **Store copy and WhatsApp number**: `data/store.json` (imported in `src/lib/store-config.ts`).
- **Secrets**: `EXEQRA_INGEST_TOKEN` (Records API), `EXEQRA_ORDER_INGEST_TOKEN` (WhatsApp workflow), Firebase vars — see `.env.example`.
- **Static assets**: `public/assets/` (products, crests, fonts, icons).

## Deploy (Vercel)

Push source only. Do not commit `.next/` or other build output. `vercel.json` sets the framework to Next.js and leaves install, build, and output on automatic detection, which overrides the old static-site dashboard settings.

Set environment variables from `.env.example`. `ALLOWED_ORIGINS` must include your production origin(s). The app uses `trailingSlash: true` so existing URLs with a trailing slash keep working.