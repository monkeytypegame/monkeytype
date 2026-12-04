# Deploying `beavertype.com` (Private Alpha + Cloudflare Access)

Exact one-time setup and deploy commands for `beavertype.com` on Cloudflare's free tier, locked behind **Cloudflare Access (Zero Trust)** with zero custom auth code.

For generic self-hosting on another domain, see [SELF_HOSTING.md](./SELF_HOSTING.md).

## Topology

Both frontend and backend share the `https://beavertype.com` origin via two Cloudflare Workers:

| Worker | Config | Route | Role |
| --- | --- | --- | --- |
| `beavertype-frontend` | [`frontend/wrangler.jsonc`](../frontend/wrangler.jsonc) | Custom Domain `beavertype.com` | Pure Workers Static Assets (`frontend/dist`, SPA fallback, `_headers`). Zero Worker invocations for static files. |
| `beavertype-backend` | [`backend/wrangler.jsonc`](../backend/wrangler.jsonc) | Route `beavertype.com/api/*` | Hono API + D1 + R2 + 6-hourly leaderboard reconciliation cron. Strips the `/api` prefix automatically. |

Why same-origin (`beavertype.com` + `beavertype.com/api/*`) instead of `api.beavertype.com`:

- **One Cloudflare Access app & cookie:** `CF_Authorization` is issued on `beavertype.com` and sent automatically by `fetch("/api/...")` as a first-party cookie.
- **No CORS preflight failures:** Same-origin API calls skip `OPTIONS` preflights (which browsers send without cookies and Cloudflare Access would otherwise block).
- **No `*.workers.dev` bypass:** Both `wrangler.jsonc` files set `"workers_dev": false` and `"preview_urls": false`, so all traffic must enter through `beavertype.com` (and Cloudflare Access).
- **Zero-code rollout:** Add beta testers in the Access policy; remove the Access app for public launch without changing code or redeploying.

## Prerequisites

- `beavertype.com` active on Cloudflare DNS.
- Node (version in [`.nvmrc`](../.nvmrc)) and [pnpm](https://pnpm.io/installation), with `pnpm i` run at the repo root.
- Wrangler authenticated:

```sh
pnpm --filter @monkeytype/backend exec wrangler login
```

---

## 1. Cloudflare D1

Create the database:

```sh
pnpm --filter @monkeytype/backend exec wrangler d1 create beavertype
```

Copy the printed `database_id` into [`backend/wrangler.jsonc`](../backend/wrangler.jsonc) (replacing `00000000-0000-0000-0000-000000000000`), then apply remote migrations (`0000_init.sql`, `0001_leaderboard_stats.sql`):

```sh
pnpm --filter @monkeytype/backend exec wrangler d1 migrations apply beavertype --remote
```

## 2. Cloudflare R2

Create the blob bucket (reserved for opt-in keystroke logs):

```sh
pnpm --filter @monkeytype/backend exec wrangler r2 bucket create beavertype-blobs
```

## 3. Firebase Auth

In the [Firebase Console](https://console.firebase.google.com/):

1. Create/select your project (default `FIREBASE_PROJECT_ID` is `beavertype`).
2. **Authentication → Sign-in method**: enable **Email/Password** (optionally **Google** / **GitHub**).
3. **Authentication → Settings → Authorized domains**: add `beavertype.com` (required for OAuth popups and email action links).
4. **Project settings → General → Your apps**: add a **Web app** and copy `apiKey`, `authDomain`, `projectId`, and `appId`.

Wire those values into both backend and frontend:

- **Backend** ([`backend/wrangler.jsonc`](../backend/wrangler.jsonc) → `vars`):
  - `FIREBASE_PROJECT_ID`: your Firebase `projectId`
  - `FIREBASE_API_KEY`: your Firebase Web `apiKey` (public client key; the backend verifies Firebase ID tokens against Google's public JWKs and calls the Identity Toolkit REST API on behalf of the user — no service account needed)
  - `CORS_ORIGINS`: `"https://beavertype.com"`
- **Frontend**: copy [`frontend/.env.production.example`](../frontend/.env.production.example) to `frontend/.env.production` (gitignored) and fill:

```sh
RECAPTCHA_SITE_KEY=<from step 4>
FIREBASE_API_KEY=<Firebase web apiKey>
FIREBASE_AUTH_DOMAIN=<projectId>.firebaseapp.com
FIREBASE_PROJECT_ID=<projectId>
FIREBASE_APP_ID=<Firebase web appId>
```

> `BACKEND_URL` defaults to `/api` in production — leave it unset for same-origin deploys.

## 4. reCAPTCHA v2, Email Routing & Optional `www` Redirect

### reCAPTCHA v2 (required for sign-up & password reset)

1. Create a **reCAPTCHA v2 ("I'm not a robot" Checkbox)** key pair for `beavertype.com` in the [reCAPTCHA Admin Console](https://www.google.com/recaptcha/admin).
2. Set `RECAPTCHA_SITE_KEY` in `frontend/.env.production`.
3. Store the secret key on the backend Worker:

```sh
pnpm --filter @monkeytype/backend exec wrangler secret put RECAPTCHA_SECRET
```

### Cloudflare Email Routing (optional, free)

The site links to `contact@beavertype.com` and `support@beavertype.com`. To forward them to your inbox:

1. Cloudflare Dashboard → `beavertype.com` → **Email → Email Routing → Get started** (adds MX and SPF records automatically).
2. **Destination addresses** → add and verify your personal email.
3. **Routing rules** → add `contact@beavertype.com` and `support@beavertype.com` (or enable **Catch-all**) → **Send to an email** → select your verified address.

### `www.beavertype.com` → `beavertype.com` redirect (optional, recommended)

Prevents `www` visitors from hitting NXDOMAIN or splitting Firebase authorized-domain / Access cookies:

1. **DNS → Records**: add a proxied (orange-cloud) `AAAA` record `www` → `100::`.
2. **Rules → Redirect Rules → Create rule**:
   - When: `Hostname` `equals` `www.beavertype.com`
   - Dynamic redirect (`301`): `concat("https://beavertype.com", http.request.uri.path)` with **Preserve query string** enabled.

## 5. Cloudflare Access (Zero Trust)

Free plan includes up to 50 seats. In the [Cloudflare Zero Trust Dashboard](https://one.dash.cloudflare.com/):

1. **Login method**: **Settings → Authentication → Login methods** → confirm **One-time PIN** is enabled (or add GitHub/Google SSO).
2. **Create application**: **Access → Applications → Add an application → Self-hosted**:
   - **Application name**: `BeaverType Alpha`
   - **Session Duration**: `24 hours` (or `7 days` / `1 month` for convenience)
   - **Application domain**: `beavertype.com` — leave **Path** empty so one app covers the SPA (`/`) and API (`/api/*`).
   - **Policies**: create an **Allow** policy (`Alpha Allowlist`) with **Include → Emails** set to your email address(es). Access is default-deny; everyone else is blocked at the edge.
   - **Advanced / Cookie settings**: keep defaults (`SameSite=Lax`, no CORS preflight bypass needed because `/api/*` is same-origin).

Why everything works cleanly behind Access:

- **Browser API calls**: same-origin `fetch("/api/...")` sends `CF_Authorization` automatically (and sets `credentials: "include"` if you ever override `BACKEND_URL` to a separate origin).
- **Firebase Auth**: the frontend calls `identitytoolkit.googleapis.com` directly, OAuth popups run on `<project>.firebaseapp.com` (and `_headers` intentionally omits strict `Cross-Origin-Opener-Policy`), and backend auth reads `Authorization: Bearer <Firebase ID token>`, which does not conflict with Access's `CF_Authorization` cookie or `Cf-Access-Jwt-Assertion` header.
- **Service Worker**: `sw.js` marks `/api/*`, `/cdn-cgi/*`, and `/version.json` as `NetworkOnly`, so Access login redirects and API responses are never cached.

### Adding beta testers / public launch

- **Invite beta testers:** Zero Trust → **Access → Applications → BeaverType Alpha → Policies** → edit the Allow policy and add their email addresses (or an Access Group). Takes effect immediately; no redeploy.
- **Public launch:** Delete the `BeaverType Alpha` application in Zero Trust (or remove its policy). No code changes or redeploys needed.

## 6. Deploy & Smoke-Test Checklist

Run from the repo root:

```sh
pnpm deploy-be
pnpm deploy-fe
```

- `pnpm deploy-be` builds workspace packages (`packages/*`), applies remote D1 migrations, and deploys `beavertype-backend` to `beavertype.com/api/*`.
- `pnpm deploy-fe` builds `frontend/dist` using `frontend/.env.production` (failing fast if `RECAPTCHA_SITE_KEY` or Firebase vars are missing) and deploys `beavertype-frontend` static assets to `beavertype.com`.

### Verification checklist

1. **Access gate (incognito):** Open `https://beavertype.com` and `https://beavertype.com/api/` in an incognito window → both redirect to the Cloudflare Access login prompt; an unlisted email is denied.
2. **No `workers.dev` bypass:** Confirm `beavertype-backend.<subdomain>.workers.dev` and `beavertype-frontend.<subdomain>.workers.dev` do not serve the app.
3. **API health & headers (signed into Access):**
   - `https://beavertype.com/api/` returns `{"message":"ok","data":null}`.
   - `https://beavertype.com/api/configuration` returns `200` JSON with `X-Compatibility-Check`.
4. **SPA & static pages:** Hard-refresh `https://beavertype.com/settings`, `https://beavertype.com/leaderboards`, and `https://beavertype.com/privacy-policy` → all return `200`.
5. **Auth & D1 round-trip:** Sign up on `https://beavertype.com/login` (verifies reCAPTCHA + Firebase + `POST /api/users/signup`), complete a typing test (`POST /api/results`), reload `/account`, and confirm the result is saved.
6. **Cron & live logs:** In Cloudflare Dashboard → **Workers & Pages → `beavertype-backend` → Settings → Triggers**, confirm `0 */6 * * *` is active; run `pnpm --filter @monkeytype/backend exec wrangler tail` to verify clean `200` logs.

### Operational snippets

- **Post an announcement banner:**

```sh
pnpm --filter @monkeytype/backend exec wrangler d1 execute beavertype --remote \
  --command "INSERT INTO announcements (id, message, level) VALUES ('alpha-1', 'Private alpha live', 1)"
```

- **Rollback a Worker deploy:**

```sh
pnpm --filter @monkeytype/backend exec wrangler rollback
```
