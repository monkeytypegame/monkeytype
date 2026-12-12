Be extremely concise. Sacrifice grammar for concision.
Frontend is partially migrated from vanilla JS to SolidJS — new components use `.tsx`, legacy code remains vanilla.
Single test file: `pnpm vitest run path/to/test.ts` (console output hidden by vitest's agent reporter: add `--reporter=default` to see it)
When running oxc lint, always use `--format agent`.
Format with `npx oxfmt <files>` (not prettier).
For style linting, use `pnpm lint-styles` (stylelint, config at repo root).
For typechecking, use `pnpm oxlint --type-aware --type-check` instead of `tsc`.
Coding standards (styling, icons, refs, modals) for writing and reviewing code: `CODING_STANDARDS.md`.
Before any browser testing, read `docs/AGENT_BROWSER.md` (dev server, `window.__mt` debug handle, gotchas).
Roadmap steps (C1, EP1…): `docs/specs/solid-monkeytype/roadmap.md`, spec beside it (`spec.md`); a step's PR updates both. Done = tests, lint and a browser check; behaviour changes outside the agreed plan: ask first. Tick the row as "Done in [commit or PR link]: <one line>", plus only what later rows depend on (PR: add the link in a follow-up commit once it's open), then update rows that cite it.
In a git worktree, run `scripts/setup-worktree.sh` before building or testing; there, pnpm tries to reinstall unless `pnpm_config_verify_deps_before_run=false` is set, else run tools via `node_modules/.bin/`.
In plan mode, before writing up a plan, ask clarifying questions if needed. At the end of plan mode, give me a list of unresolved questions to answer, if any. Make them concise.
Before creating a PR, read `docs/CONTRIBUTING.md` and follow the naming conventions.
PR bodies: no screenshots in this repo (not attached to PRs) — Evidence is a diff sketch, output, or test run.
