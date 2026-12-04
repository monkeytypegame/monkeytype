# BeaverType

**BeaverType is the typing site built to make you faster.**

## Mission

North star: words per minute gained per hour of practice. Every feature is judged by whether it moves that number.

1. **Faster at your goal.** Progress is measured on the test you train for.
2. **Intelligent over customizable.** Training adapts to you, with opinionated defaults.
3. **Algorithmic and explainable.** Every insight traces back to your own keystrokes.
4. **Honest about evidence.** Show the uncertainty; claim a drill works only once data shows it.
5. **Rest is part of training.** Quality over volume.
6. **Your data is yours.** Keystroke uploads are opt-in and deletable.
7. **Open source.** GPL-3.0, built on Monkeytype.

Read more in [docs/VISION.md](./docs/VISION.md) and [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md).

# About

BeaverType ([beavertype.com](https://beavertype.com)) is an open-source fork of [Monkeytype](https://github.com/monkeytypegame/monkeytype). It keeps the typing test (time, words, quote and custom modes), accounts, results history, personal bests and leaderboards, and builds on them to help typists genuinely get faster.

# Run locally

Prerequisites: Node (version in [.nvmrc](./.nvmrc)), [pnpm](https://pnpm.io/installation) and Java 11+ (for the Firebase Auth Emulator).

```sh
pnpm i
pnpm dev
```

This starts, together:

- the frontend (Vite) at http://localhost:3000
- the backend (Hono on `wrangler dev`, with local D1/R2 under `backend/.wrangler/`) at http://localhost:5005, after applying the D1 migrations
- the Firebase Auth Emulator at http://127.0.0.1:9099 (no Firebase project or config needed)

Sign up on the site (any email works, nothing is sent), take a test, and it shows up in your account and on the leaderboard (in dev, the 2 hour minimum typing time for leaderboards is skipped).

With `pnpm dev` running, `pnpm seed` (in another terminal) adds a user `test@example.com` / `password` with ~3 months of results, and an announcement. Local data survives restarts: accounts in `.firebase-emulator/`, the database in `backend/.wrangler/`. Delete both to start over.

Backend details (schema, migrations, deploying): [backend/README.md](./backend/README.md), [docs/schema.md](./docs/schema.md), and [docs/DEPLOY.md](./docs/DEPLOY.md).

# Bug report or Feature request

If you encounter a bug or have a feature request, [create an issue](https://github.com/speedybeaver/beavertype/issues) or [send us an email](mailto:contact@beavertype.com).

# Want to Contribute?

Refer to [CONTRIBUTING.md](./docs/CONTRIBUTING.md).

# Code of Conduct

Before contributing to this repository, please read the [code of conduct](./docs/CODE_OF_CONDUCT.md).

# Security

To report a security vulnerability, please refer to [SECURITY.md](./docs/SECURITY.md).

# Credits and license

BeaverType is built on [Monkeytype](https://github.com/monkeytypegame/monkeytype), created by [Miodec](https://github.com/Miodec) and its [contributors](https://github.com/monkeytypegame/monkeytype/graphs/contributors). Like Monkeytype, it is licensed under the [GPL-3.0](./LICENSE). BeaverType is not affiliated with or endorsed by Monkeytype.

The name is a nod to MIT's beaver.
