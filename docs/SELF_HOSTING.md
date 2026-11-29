# Self hosting

BeaverType runs on Cloudflare (a Worker with D1 and R2 for the backend, any static host for the frontend) and Firebase Auth. There are no containers or database servers to run. To run it on your own machine for development, see [Run locally](../README.md#run-locally) instead.

## You need

- Node, the version in [`.nvmrc`](../.nvmrc), and [pnpm](https://pnpm.io/installation). Run `pnpm i` at the repo root.
- A Cloudflare account (the free plan is enough) with `wrangler` logged in: `pnpm --filter @monkeytype/backend exec wrangler login`.
- A Firebase project with Authentication on: enable the Email/Password provider (Google is optional) and add your site's domain under Authentication > Settings > Authorized domains.
- A reCAPTCHA v2 ("I'm not a robot" checkbox) key pair for your domain, from the [reCAPTCHA admin console](https://www.google.com/recaptcha/admin). Sign up and password reset require it.

## Backend

Follow [backend/README.md > Deploy](../backend/README.md#deploy): create the D1 database and R2 bucket, set `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY` (the Firebase web API key) and `CORS_ORIGINS` (your frontend's origin) in `backend/wrangler.jsonc`, `wrangler secret put RECAPTCHA_SECRET`, then `pnpm --filter @monkeytype/backend run deploy`. It applies the D1 migrations, then deploys the Worker.

The backend verifies Firebase ID tokens against Google's public keys, so it needs no Firebase service account. Leaderboards are computed on read: there is no cron job to set up.

## Frontend

1. Copy `frontend/src/ts/constants/firebase-config-example.ts` to `firebase-config-live.ts` in the same folder and fill it with your Firebase web app config (Project settings > General > Your apps).
2. Create `frontend/.env`:

   ```
   BACKEND_URL=https://<your worker>.workers.dev
   RECAPTCHA_SITE_KEY=<your reCAPTCHA site key>
   ```

3. `pnpm --filter @monkeytype/frontend build`, then serve `frontend/dist` from any static host (for example Cloudflare Workers static assets or Pages). Serve it over HTTPS: browsers disable APIs the site needs (such as `crypto.randomUUID`) on plain HTTP outside `localhost`.

## Announcements

Site-wide banners are rows in the `announcements` table; the command is in [backend/README.md](../backend/README.md#deploy).
