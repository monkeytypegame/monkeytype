# Database schema (D1)

Source of truth: [`backend/src/db/schema.ts`](../backend/src/db/schema.ts) (Drizzle). Migrations in `backend/migrations/` are generated from it with `pnpm --filter @monkeytype/backend db:generate`, never written by hand.

Rule of thumb: a field gets its own column when a query filters, sorts or aggregates on it, or SQL updates it in place (counters). Data that is always read and written whole (config, personal bests, tags) is a JSON text column.

| Table | Upstream (Mongo) | Purpose |
| --- | --- | --- |
| `users` | `users` | One row per account, keyed by Firebase uid. |
| `results` | `results` | Test history. |
| `leaderboard_entries` | `leaderboards.*` + `users.lbPersonalBests` | Best result per user per leaderboard. |
| `leaderboard_stats` | — | Cached total count and 0.5-WPM bucket histogram per leaderboard (1 row per board). |
| `configs` | `configs` | Synced settings, one row per user. |
| `presets` | `presets` | Saved settings presets. |
| `announcements` | `psa` | Site wide banners (upstream "PSAs"). |
| `quote_ratings` | `quote-rating` | Rating totals per quote. |
| `public_stats` | `public` | Site wide counters (single row, `id = 1`). |

All per-user tables cascade on user delete.

## users

- Columns: `uid` (PK), `name` (unique, case insensitive), `email`, `added_at`, flags (`banned`, `lb_opt_out`, `verified`, `needs_to_change_name`), `last_name_change`, counters (`xp`, `started_tests`, `completed_tests`, `time_typing` in seconds).
- JSON: `personal_bests`, `tags` (each with its own PBs), `custom_themes`, `result_filter_presets`, `streak`, `test_activity` (tests per day per year), `lb_memory`, `favorite_quotes`, `quote_ratings` (this user's own ratings), `profile_details`, `last_result_hashes` (duplicate result check).
- Dropped from upstream: discord, inbox, inventory/badges, premium, ips, name history, ape keys, bananas, `lbPersonalBests` (replaced by `leaderboard_entries`).

## results

- Columns: `id` (24 hex chars, time sortable, same shape as upstream ObjectIds), `uid`, `timestamp`, `mode`, `mode2`, `language`, `wpm`, `acc`, `is_pb`.
- `data` (JSON): the rest of the result (`rawWpm`, `charStats`, `consistency`, `tags`, ...), default values omitted like upstream. Optional `adaptiveKind` (`"adaptive" | "probe"`) marks adaptive-engine runs (absent = free run; no column, no migration).
- `chart_data`, `key_spacing_stats`, `key_duration_stats` (JSON): only read when one result is opened, so the history list skips them.
- Index `(uid, timestamp)`: history, last result, result spacing check.

## leaderboard_entries & leaderboard_stats

- `leaderboard_entries`: PK `(mode, mode2, language, uid)`, indexes `leaderboard_rank` `(mode, mode2, language, wpm DESC, acc DESC, timestamp ASC)` and `leaderboard_entries_uid` `(uid)`. Stores `wpm`, `acc`, `raw`, `consistency`, `timestamp`.
- Written only when a result is a PB in a leaderboard mode (time 15/60, no lazy mode) and beats the stored entry, so it costs at most one write per PB.
- `leaderboard_stats`: PK `(mode, mode2, language)` — one row per board holding total eligible `count` and a JSON `buckets` map of 0.5-WPM buckets (`b${Math.floor(wpm * 2)}` -> eligible count).
- Maintained atomically via SQLite JSON1 updates (`json_set` / `json_remove`) inside the write batches (`addResult`, `users.delete`, `users.reset`, `deletePersonalBests`, `optOutOfLeaderboards`), lazily built on first read if absent, and reconciled every 6 hours by a Cron Trigger (`0 */6 * * *`) for out-of-band SQL edits (e.g. manual bans).
- Reads:
  - `GET /users` does **not** query `leaderboard_entries` or `leaderboard_stats` (ranks on `/account` are fetched lazily via `GET /leaderboards/rank`).
  - `GET /leaderboards` reads `count` in 1 row from `leaderboard_stats` and paginates via `leaderboard_rank`.
  - `GET /leaderboards/rank` reads the user's entry by PK, reads `leaderboard_stats` (1 row) to sum higher 0.5-WPM buckets in memory, and scans only eligible entries in `[entry.wpm, (bucket + 1) / 2)` via `leaderboard_rank`.

## Free tier budget (100k rows written/day, 5M rows read/day)

Saving a result writes: 1 result row (+1 index), 1 user row, 1 `public_stats` row, and on a leaderboard PB 1 entry (+2 indexes) plus at most 1 `leaderboard_stats` row (when moving across a 0.5-WPM bucket). Roughly 15k+ results/day fit in the write limit. Profile loads (`GET /users`) read 1 row (`users` PK) and never scan `leaderboard_entries`.

## R2

Binding `BLOBS` (bucket `beavertype-blobs`) stores synced keystroke logs and analysis goals for signed-in accounts, strictly isolated under `logs/{userId}/`:

- **Batches:** `logs/{userId}/{yyyy-mm}/{batchId}.json.gz` — gzipped JSON session batches (`{ v: "1.1", batchId, uploadedAt, logs: RawLogV1_1[] }`, up to 200 logs / 2 MB compressed) covering both completed and aborted runs. Format in [ARCHITECTURE.md](./ARCHITECTURE.md#raw-keystroke-log-v11-locked).
- **Goals:** `logs/{userId}/goals.json` — JSON payload (`{ updatedAt, activeGoalId?, goals }`, max 50 goals).
- **Endpoints:** `POST /keystroke-logs/batches`, `GET /keystroke-logs/batches`, `GET /keystroke-logs/batches/:month/:batchId`, `DELETE /keystroke-logs`, `GET /keystroke-logs/goals`, and `PUT /keystroke-logs/goals` (all Firebase Bearer-authenticated and scoped to the caller's `uid`).
- **Zero D1 scans:** Discovery uses R2 prefix listing (`logs/{userId}/`), and client-side `align()` / `accumulate()` keeps Worker CPU well below the 10 ms cap.
- **Full deletion:** `purgeUserKeystrokeLogs(blobs, uid)` paginates through `logs/{userId}/` and deletes up to 1,000 keys per call. Wired into `DELETE /keystroke-logs`, `users.delete`, and `users.reset`.
