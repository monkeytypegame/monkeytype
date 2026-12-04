# Self hosting

BeaverType runs on Cloudflare (a Worker with D1 and R2 for the backend, Workers Static Assets or any static host for the frontend) and Firebase Auth. There are no containers or database servers to run. For the production `beavertype.com` deployment with Cloudflare Access (Zero Trust), see [DEPLOY.md](./DEPLOY.md). To run locally for development, see [Run locally](../README.md#run-locally).

## You need

- Node, the version in [`.nvmrc`](../.nvmrc), and [pnpm](https://pnpm.io/installation). Run `pnpm i` at the repo root.
- A Cloudflare account (the free plan is enough) with `wrangler` logged in: `pnpm --filter @monkeytype/backend exec wrangler login`.
- A Firebase project with Authentication on: enable the Email/Password provider (Google is optional) and add your site's domain under Authentication > Settings > Authorized domains.
- A reCAPTCHA v2 ("I'm not a robot" checkbox) key pair for your domain, from the [reCAPTCHA admin console](https://www.google.com/recaptcha/admin). Sign up and password reset require it.

## Backend

Follow [backend/README.md > Deploy](../backend/README.md#deploy): create the D1 database and R2 bucket, set `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY` (the Firebase web API key), `CORS_ORIGINS` (your frontend's origin), and `routes` (or `"workers_dev": true` if using `workers.dev`) in `backend/wrangler.jsonc`, `wrangler secret put RECAPTCHA_SECRET`, then `pnpm deploy-be`. It builds workspace packages, applies the D1 migrations, and deploys the Worker.

The backend verifies Firebase ID tokens against Google's public keys, so it needs no Firebase service account. Leaderboards maintain `leaderboard_stats` incrementally, and `backend/wrangler.jsonc` schedules a 6-hourly cron (`0 */6 * * *`) to reconcile out-of-band SQL edits.

## Frontend

1. Copy [`frontend/.env.production.example`](../frontend/.env.production.example) to `frontend/.env.production` and fill `RECAPTCHA_SITE_KEY` and your Firebase web app config (`FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID`). Alternatively, copy `frontend/src/ts/constants/firebase-config-example.ts` to `firebase-config-live.ts` in the same folder.
2. `BACKEND_URL` defaults to same-origin `/api` (which `beavertype-backend` strips automatically). If hosting the API on a separate origin, set `BACKEND_URL=https://api.example.com` in `frontend/.env.production` and add your frontend origin to `CORS_ORIGINS` in `backend/wrangler.jsonc`.
3. Run `pnpm build-fe` and serve `frontend/dist` from any static host (or configure [`frontend/wrangler.jsonc`](../frontend/wrangler.jsonc) and run `pnpm deploy-fe` for Cloudflare Workers Static Assets). Serve it over HTTPS: browsers disable APIs the site needs (such as `crypto.randomUUID`) on plain HTTP outside `localhost`.

## Announcements

Site-wide banners are rows in the `announcements` table; the command is in [backend/README.md](../backend/README.md#deploy).
