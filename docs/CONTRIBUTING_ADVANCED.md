# Contributing - Advanced

For changes you need to run and test locally. For themes, languages, quotes and commit message rules, see [CONTRIBUTING.md](./CONTRIBUTING.md).

## Setup

You need:

- Node, the version in [`.nvmrc`](../.nvmrc) (24). `nvm install && nvm use` picks it up. Node 25 is not supported.
- [pnpm](https://pnpm.io/installation), the version in the root `package.json` `packageManager` field.
- Java 11+, for the Firebase Auth Emulator.
- Git. On Windows, run `git config --global core.autocrlf false` before cloning.

No Docker, database server or Firebase project is needed. Then follow [Run locally](../README.md#run-locally) in the README: `pnpm i && pnpm dev` starts the frontend, the backend and the Auth Emulator together.

## How the pieces fit

| Part | Local | Production |
| --- | --- | --- |
| Frontend (`frontend/`) | Vite at http://localhost:3000 | static build (`frontend/dist`) |
| Backend (`backend/`) | Hono on `wrangler dev` at http://localhost:5005 | Cloudflare Worker |
| Database | D1 (SQLite) under `backend/.wrangler/` | D1 |
| Blob storage | R2 under `backend/.wrangler/` (bound, unused yet) | R2 |
| Auth | Firebase Auth Emulator at http://127.0.0.1:9099, accounts in `.firebase-emulator/` | Firebase Auth |

The backend implements the ts-rest contracts in `packages/contracts`. Backend layout, tests and migrations: [backend/README.md](../backend/README.md). Schema: [schema.md](./schema.md).

Useful commands from the repo root:

- `pnpm dev-fe`: frontend only (no account features without a backend)
- `pnpm dev-be`: backend and Auth Emulator only
- `pnpm seed` (with `pnpm dev` running): a user `test@example.com` / `password` with ~3 months of results
- To start over, stop `pnpm dev` and delete `backend/.wrangler/` and `.firebase-emulator/`

`BACKEND_URL` in `frontend/.env` points the frontend at another backend (for example `http://<your IP>:5005` to test from another device). `FIREBASE_EMULATOR=false` there makes dev use your own Firebase project from `frontend/src/ts/constants/firebase-config.ts` instead of the emulator.

## Standards

Formatting and linting ([Oxc](https://github.com/oxc-project/oxc): oxfmt, oxlint) run on every commit. Coding standards: [CODING_STANDARDS.md](../CODING_STANDARDS.md).

