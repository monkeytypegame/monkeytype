# Admin panel

Uses the `admin` endpoints of the backend. Each endpoint in
`packages/contracts/src/admin.ts` declares the admin level it needs, and
the panel only shows what the signed in admin's level allows.

## Local

1. `pnpm dev-be` and `pnpm dev-admin`, which serves http://localhost:3002
2. In `backend`: `pnpm tsx src/cli/admin-invite.ts <name>` prints an invite link
   for an owner. Open it to create a passkey.

## Production

- `BACKEND_URL=... pnpm turbo build --filter @monkeytype/admin-panel` creates static
  files in `dist`. The host has to serve `index.html` for unknown paths.
- The backend needs `ADMIN_PANEL_ORIGIN`, see `backend/example.env`.
- The panel's own data, like accounts and the audit log, is in a database next
  to the main one, called `<DB_NAME>-admin-panel`. The backend's database user
  has to be allowed to read and write it.
- `node dist/cli/admin-invite.js <name>` creates the first owner, or a new one
  if every owner lost their passkey or got locked out.
- The deploy page needs `GITHUB_DEPLOY_TOKEN`. The keys of the servers are in the
  infrastructure repo, whose readme has the setup.
