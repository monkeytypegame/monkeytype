Status: implemented (PR #8643, not yet merged)

# Spec: saved event log

Decisions were settled in a grilling session on 2026-12-01. Terms follow `GLOSSARY.md` (**Event log**, **Saved event log**). Validation logic lives in the private anticheat module (`backend/src/anticheat/private/`, gitignored); its follow-up plan is `backend/src/anticheat/private/EVENT_LOG_PLAN.md`.

## Problem Statement

Admins investigating suspicious high-speed results only see a result's summary stats (wpm, key spacing/duration stats). The full event log, which the client already records for every test, is thrown away. Admins want to open a fast typist's actual typing in the event log viewer.

Storing every log is too expensive (~130 KB of BSON per 80 wpm log). Storing one per user, for fast results only, compressed, is cheap.

## Solution

For each user, keep one event log: the one from their fastest time 60 result at or above a configurable speed (default 130 wpm). The client uploads it with the result, anticheat validates it, the server stores it gzipped in its own collection, and admins fetch it through an admin endpoint, as stored.

## Size (measured on synthetic logs, see "Measurements")

- 130+ wpm is about 4.3% of the 537k time 60 leaderboard users (~23k). Scaled to all 4.3M users (an upper bound): ~184k users.
- serialized + gzip: ~5–15 KB per log (130–200 wpm; a 123 wpm log measured 5.1 KB, see "Measurements"), so ~0.5 GB for 23k users, ~3 GB at the 184k upper bound.

## Settled decisions

### Eligibility

1. Only PB-eligible time 60 results count (the same funbox, stop on letter and bailed out exclusions as the personal best check; custom is excluded by being time 60), any language, punctuation, numbers or lazy mode. Lazy mode results qualify: it only splits leaderboard PBs, not personal bests.
2. The result's wpm must be at or above `configuration.results.savedEventLog.minWpm`.
3. New configuration: `results.savedEventLog: { enabled: boolean, required: boolean, minWpm: number }`, default `{ enabled: false, required: false, minWpm: 130 }`. `enabled: false` is a kill switch: logs are neither required, validated nor stored. `required` only controls rejecting a qualifying result that has no log (rule 16). Rollout: deploy, turn on `enabled` (logs from updated clients are validated and saved, older clients' results still save), wait for clients to update, then turn on `required`.
4. One saved event log per user for now (`slot: "fastest60"`). A strictly faster result replaces it; a tie keeps the older one. The `slot` field leaves room for more logs per user later (eg. one per language), without a migration.

### Serialized format

5. In memory the log stays rows (`EventLog`: `{ context, events }`, each event with `testMs`); live stats, the viewer and replay read it. Stored, uploaded and pasted into the viewer, it is a `SerializedEventLog`, a column layout: `serializeEventLog` / `deserializeEventLog`, and `parseSerializedEventLog` (schema check, then deserialize). The viewer's paste box and the "copy event log" command use the same format.
6. Shape: `{ version: 1, context, types, deltaCentiMs, keydown, keyup, timer, input, composition }`:
   - `types`: a char per event, in order (`d` keydown, `u` keyup, `t` timer, `i` input, `c` composition),
   - `deltaCentiMs`: an integer per event, in hundredths of a millisecond (the precision `testMs` already has: it is `roundTo2`'d), the time since the **previous event**; the first event's is since test start (`testMs` 0), so it can be negative (a pre-start keydown). Deserializing is a running sum from 0, divided by 100, which restores the exact `testMs`,
   - per type, one array per data field over that type's events, `null` where an event lacks the field. Deserializing checks every column's length and validates the rebuilt events with the row schema.
   Why: every field name is written once instead of once per event, and deltas between events repeat constantly where absolute timestamps never do. Measured on one 1906-event log: 14.9 KB gzipped as rows with `testMs`, 5.1 KB as columns (8.8 KB with `testMs` columns).
7. Stored gzipped, end to end: the client gzips (`CompressionStream("gzip")`), the server stores the bytes it received. No `encoding` field: gzip is identifiable by its magic bytes (`1f 8b`), the shape by `version`.
8. Rejected alternatives, for the record: plain row objects (~5–40 GB, fine at this volume but no reason to skip a free gzip), rows with only `testMs` as deltas (readable by eye, but twice the columns' size), brotli (~35% smaller but needs a server re-encode as browsers can't produce it), msgpack, zstd with a trained dictionary (≤8%, logs are too large for a dictionary to help), mongo's own block compression on plain objects (~20 KB per log, larger than gzip, and full-size in the WiredTiger cache).

### Shared code

9. `@monkeytype/schemas/event-log` holds only what the backend reads: `EventLogContextSchema`, `SerializedEventLogSchema` (with `EVENT_LOG_VERSION`; the columns are unchecked arrays there), and `qualifiesForSavedEventLog` (rules 1–3, shared by client and server so they can't disagree) with the `fastest60` slot. `qualifiesForSavedEventLog` takes `funboxCanGetPb` from the caller: `schemas` can't import `@monkeytype/funbox`, which depends on it. Everything else stays in the frontend (`test/engine/events/types.ts`: event schemas, `EventLog`; `serialize.ts`: `serializeEventLog`, `deserializeEventLog`, `parseSerializedEventLog`; `constants/keys.ts`: `Keycode`; `test/engine/input-type.ts`).
   Used by the frontend (eligibility; its serialize builds on the schema) and backend (eligibility, the serialized schema for the admin endpoint). Anticheat needs to deserialize: moving `deserializeEventLog` and the event schemas to shared code is part of its follow-up.
10. Delete the leftover untracked `packages/test-events-codec/` (June build output only, no source in git). Done.
11. The pure stats functions (`frontend/src/ts/test/engine/events/stats.ts`) are **not** moved in this work. That move belongs to the anticheat follow-up.

### Upload

12. `AddResultRequestSchema` (`packages/contracts/src/results.ts`) gains `eventLog?: string`: base64 of the gzipped serialized JSON, **beside** `result`, so the result hash (`objectHash(result)`) is unaffected.
13. The client attaches it to **every** qualifying result (rule 1–2 with `enabled`), not just ones that beat the user's snapshot PB. The client can't know the saved log's wpm (eg. a PB set before this feature has no saved log), so the server decides whether to keep it.
14. The client reads `enabled` and `minWpm` from the configuration it already fetches, and checks them with the shared `qualifiesForSavedEventLog`.
15. Body size: keep express's default 100 KB `json()` limit (`backend/src/app.ts`). Measured worst case: ~47 KB at 250 wpm, ~54 KB at 300; the limit is reached at ~580 wpm on synthetic logs (~480–530 for real, messier logs), far above the human time 60 record.

### Server: add result

16. Validation happens before any write, in this order relative to the existing checks:
    - a qualifying result (rules 1–3) with no `eventLog`, while `required` is on → reject `467 EVENT_LOG_MISSING` ("Event log required"); while it's off, the result is saved without a log,
    - otherwise, when a qualifying result has a log, call anticheat `validateEventLog(completedEvent, { eventLog })` (in `AnticheatModule`, `@monkeytype/schemas/anticheat`) and write its verdict's `logs` → `pass: false` rejects `468 EVENT_LOG_INVALID` ("Event log invalid"), whatever `required` is. A log sent with a non-qualifying result (or with `enabled` off) is ignored: neither validated nor stored. No autoban (unlike `validateKeys`): new checks will have false positives at first; revisit once trusted.
17. **All** log checks live in anticheat: base64 decode, compressed and decompressed size caps (zip-bomb guard), gunzip, JSON parse, the serialized schema and deserializing (`parseSerializedEventLog`, today frontend only: see rule 9), and the content checks. The public stub (`backend/src/anticheat/index.ts`) gains `validateEventLog` returning `{ pass: true, logs: [] }`, so dev and self-hosted setups store without checks. The public backend does no decoding on this path.
18. Writes: insert the result first, then conditionally upsert the saved event log with the result's id. If the log write fails (a DB error), log the error and still return success: the result is saved without a saved log. With `required` on, validation already ran, so this is the only way a qualifying result ends up without one.
19. New status codes in `backend/src/constants/monkey-status-codes.ts` (467 and 468 are free), listed in the add-result contract's responses.

### Storage

20. Separate collection `eventLogs`, not the user document: `getUser` (`backend/src/dal/user.ts`) loads full user documents unprojected from 7 call sites, mongo caches the whole document even with a projection, and every result save rewrites the user document.
21. Document: `{ _id, uid, slot, wpm, acc, timestamp, resultId, language, punctuation, numbers, eventLog: Binary }`, unique index on `{ uid, slot }`. `eventLog` holds the gzip bytes (base64 decoded) as received.
22. Replace rule as a single conditional upsert: match `{ uid, slot, wpm: { $lt: newWpm } }`, insert when none exists. A duplicate-key error means a log already exists: usually equal or faster ("not faster", not an error), but a concurrent slower one may have just been inserted, so it retries once as a plain conditional update (no upsert).

### Lifecycle

23. Delete the user's saved event logs on account deletion (`services/user-deletion`), account reset (`resetUser`) and personal best clear (`clearPb`).
24. Keep them on bans (admins may need them as evidence) and on `clearTagPb`.

### Admin read

25. `GET /admin/eventLogs/:uid` (optional `slot`, default `fastest60`), behind the same protection as the other `backend/src/api/routes/admin.ts` routes. Returns the metadata and the `SerializedEventLog` as stored (unzipped, schema checked, not deserialized), ready to paste into the event log viewer, which deserializes it. 404 when there is none. Decompression is capped at 10 MB (a stored log is only checked by anticheat, and the public stub checks nothing); a log that can't be unzipped or doesn't match the schema returns a 500 "Saved event log can't be decoded".

### Frontend

26. Encode + gzip + base64 the log at save time when the result qualifies, send it with the result.
27. Add 467 and 468 to the no-retry list (retrying sends the same log). The list and the message rewrites moved from `test-logic.ts` into `frontend/src/ts/test/result-save-failure.ts` (`describeSaveFailure`), to be testable.
28. Rewrite their messages, as the "Old key data format" one is:
    - 467: "Event log missing. Please refresh the page to download the new update. If the problem persists, please contact support."
    - 468: "Your test's event log failed validation, so this result couldn't be saved. If this keeps happening, please contact support."

## Testing

- Frontend `serialize.ts`: serialize → JSON → `parseSerializedEventLog` deep-equals the log (including a negative first `testMs`, composition and timer events, every optional flag); `deltaCentiMs` is always an integer; a char per event and a column per field with `null` where absent; rejects the row format, mismatched column lengths and invalid rebuilt events.
- `@monkeytype/schemas/event-log`: `qualifiesForSavedEventLog` accepts and rejects per rules 1–3.
- Backend add-result (existing controller tests): qualifying result without a log → 467 while `required`, saved without one while not; stub `validateEventLog` mocked to `pass: false` → 468 with its logs written and nothing written (also while not `required`); below threshold, non-time-60, not PB-eligible or `enabled: false` → no log required and none stored; log write failure still returns 200 with the result saved. Faster/slower/equal replacement is covered by the DAL tests.
- DAL (integration, needs Docker): conditional upsert, tie keeps the older log, concurrent logs keep the fastest; `deleteAll` deletes only the user's. Lifecycle deletes (user deletion, reset, `clearPb`; nothing on `clearTagPb`) are covered by the user controller tests.
- Admin endpoint: returns the serialized log as stored; 404 when none; 500 with a clear message for a stored log that isn't a serialized log or decompresses past the cap; rejects non-admins.
- Frontend: the upload is base64 gzipped serialized JSON that parses back to the log for a qualifying result, and absent for a non-qualifying one or before the configuration loaded; 467/468 are not retried and show the rewritten messages. (Not covered: that `saveResult` puts the upload in the request body; the browser check does.)
- Browser check: a 130+ time 60 result in dev (lower `minWpm` in the dev configuration to test at a normal speed), then fetch it through the admin endpoint and load it in the event log viewer.

## Out of scope

- The actual checks inside `validateEventLog` (private module, see `backend/src/anticheat/private/EVENT_LOG_PLAN.md`).
- Moving the stats functions out of the frontend (same follow-up).
- Any user-facing read of the saved event log, and the admin panel UI itself.
- More than one slot per user.

## Measurements

Synthetic 60 s english logs (english_1k words, lognormal flight and hold times, rollover, 4% errors with backspace), scripts kept in the session scratchpad. Average KB per log, mix of 40–200 wpm (average ~107):

| Format | raw | gzip | brotli |
|---|---|---|---|
| row JSON | 130 | 13.2 | 10.2 |
| row JSON, `testMs` as integer deltas | 123 | 9.5 | 7.4 |
| hand-packed columnar, msgpack | 12 | 6.9 | 5.2 |

Where row bytes go (200 wpm, as BSON): keys 52%, values 38%, BSON structure 10%. Input events 50%, keydown 23%, keyup 22%. Compression removes the repeated keys almost entirely; what it can't remove is the absolute timestamps.

One real (browser-automated) 1906-event, 123 wpm log:

| Format | raw | gzip |
|---|---|---|
| rows, `testMs` | 166.9 | 14.9 |
| rows, `deltaCentiMs` | 170.9 | 9.9 |
| columns, `testMs` | 54.3 | 8.8 |
| columns, `deltaCentiMs` (chosen) | 47.1 | 5.1 |
