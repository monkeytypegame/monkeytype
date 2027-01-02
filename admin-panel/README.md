# Admin panel

Uses the `admin` endpoints of the backend. Each endpoint in
`packages/contracts/src/admin.ts` declares the admin level it needs, and
the panel only shows what the signed in admin's level allows.

## Local

1. `pnpm dev-be` and `pnpm dev-admin`, which serves http://localhost:3002
2. In `backend`: `pnpm tsx src/cli/admin-invite.ts <name>` prints an invite link
   for an owner. Open it to create a passkey.

## Production

- It's hosted on Firebase, in the same project as the site. `firebase.json` has the
  site, and a Content-Security-Policy that only allows what the panel loads now: add
  new hosts there.
- "Deploy" in the infrastructure repo's GitHub Actions deploys it, which is also what
  the button on the deploy page starts.
- The backend needs `ADMIN_PANEL_ORIGIN`, see `backend/example.env`.
- The panel's own data, like accounts and the audit log, is in a database next
  to the main one, called `<DB_NAME>-admin-panel`. It has a user of its own, so that
  a leaked `DB_URI` isn't enough to become an admin. That user can't change or delete
  the audit log. Without `ADMIN_DB_URI` only the panel stops working, not the API.

  Create the role in `mongosh`, as a user who can manage users. `panelDb` has to be
  `<DB_NAME>-admin-panel`:
  ```js
  const panelDb = "monkeytype-admin-panel";
  const admin = db.getSiblingDB("admin");
  const allow = (collection, actions) => ({ resource: { db: panelDb, collection }, actions });
  admin.createRole({
    role: "adminPanel",
    roles: [],
    privileges: [
      ...["admin-accounts", "admin-sessions", "admin-challenges", "admin-tools"].map((it) =>
        allow(it, ["find", "insert", "update", "remove", "createIndex"]),
      ),
      allow("admin-audit-log", ["find", "insert"]),
    ],
  });
  db.getSiblingDB(panelDb)["admin-audit-log"].createIndex({ timestamp: -1, _id: -1 });
  ```
  Then the user. It asks for a password: use a long one with only letters and digits,
  because others need to be escaped in `ADMIN_DB_URI`.
  ```js
  db.getSiblingDB("admin").createUser({
    user: "admin-panel",
    pwd: passwordPrompt(),
    roles: ["adminPanel"],
  });
  ```
  The user in `DB_URI` must not have access. Signed in as that one, this has to fail
  with "not authorized":
  ```js
  const panelDb = "monkeytype-admin-panel";
  db.getSiblingDB(panelDb).getCollection("admin-accounts").findOne();
  ```
- If the user in `DB_URI` is limited to single collections, the panel also needs
  these in the main database: `job-runs` (find, insert, update), `links` (find,
  insert, update, remove), `psa` (find, insert, remove), `errors` and `logs` (find).
- `node dist/cli/admin-invite.js <name>` creates the first owner, or a new one
  if every owner lost their passkey or got locked out.
- Searching for users needs these indexes, or it reads every user. Create them in
  `mongosh`, on the main database:
  ```js
  // the search asks for this one by its name
  db.users.createIndex({ name: 1 }, { name: "name_plain" });
  db.users.createIndex(
    { discordId: 1 },
    { partialFilterExpression: { discordId: { $exists: true } } },
  );
  ```
  It also uses the ones on `uid`, `email` and `name` with the collation
  `{ locale: "en", strength: 1 }`.
- The deploy page needs `GITHUB_DEPLOY_TOKEN`. The keys of the servers are in the
  infrastructure repo, whose readme has the setup.
