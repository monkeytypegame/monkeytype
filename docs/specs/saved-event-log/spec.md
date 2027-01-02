Status: implemented (PR #8643, not yet merged)

# Spec: saved event log

Decisions were settled in a grilling session on 2026-12-01. Terms follow `GLOSSARY.md` (**Event log**, **Saved event log**). Validation logic lives in the private anticheat module (`backend/src/anticheat/private/`, gitignored); its follow-up plan is `backend/src/anticheat/private/EVENT_LOG_PLAN.md`.

## Problem Statement

Admins investigating suspicious high-speed results only see a result's summary stats (wpm, key spacing/duration stats). The full event log, which the client already records for every test, is thrown away. Admins want to open a fast typist's actual typing in the event log viewer.

Storing every log is too expensive (~130 KB of BSON per 80 wpm log). Storing one per user, for fast results only, compressed, is cheap.

## Solution

For each user and configured key (default `time60`), keep one event log: the one from their fastest result matching it at or above a configurable speed (default 130 wpm). The client uploads it with the result, anticheat validates it, the server stores it gzipped in its own collection, and admins fetch it through an admin endpoint, compressed as uploaded.

## Size (measured on synthetic logs, see "Measurements")

- 130+ wpm is about 4.3% of the 537k time 60 leaderboard users (~23k). Scaled to all 4.3M users (an upper bound): ~184k users.
- compressed (columns + gzip): ~5–15 KB per log (130–200 wpm; a 123 wpm log measured 5.1 KB, see "Measurements"), so ~0.5 GB for 23k users, ~3 GB at the 184k upper bound.

## Settled decisions

### Eligibility

1. Only PB-eligible results matching one of `configuration.results.savedEventLog.keys` count (the same funbox, stop on letter and bailed out exclusions as the personal best check), any punctuation, numbers or lazy mode. A key is `${mode}${mode2}` for any language (`time60`) or `${language}${mode}${mode2}` for one (`englishtime60`); any mode. Default `["time60"]`. The first key a result matches is its slot (rule 4). Lazy mode results qualify: it only splits leaderboard PBs, not personal bests.
2. The result's wpm must be at or above `configuration.results.savedEventLog.minWpm`.
3. New configuration: `results.savedEventLog: { enabled: boolean, required: boolean, minWpm: number, keys: string[] }`, default `{ enabled: false, required: false, minWpm: 130, keys: ["time60"] }`. `enabled: false` is a kill switch: logs are neither required, validated nor stored. `required` only controls rejecting a qualifying result that has no log (rule 16). Rollout: deploy, turn on `enabled` (logs from updated clients are validated and saved, older clients' results still save), wait for clients to update, then turn on `required`.
4. One saved event log per user per slot; a result goes to one slot, the first configured key it matches (`["englishtime60", "time60"]`: an english result fills `englishtime60` only). Removing a key keeps the logs already in its slot. A strictly faster result replaces the slot's log; a tie keeps the older one.

### Compressed format

5. In memory the log stays rows (`EventLog`: `{ version: 1, context, events }`, each event with `testMs`; the compressed form copies `version` from it); live stats, the viewer and replay read it. Uploaded, returned and pasted into the viewer, it is a `CompressedEventLog`: base64 of a 9-byte marker followed by the gzipped JSON of a column layout. The marker is the bytes that base64-encode to `MTEVENTLOG//` (12 chars = exactly 9 bytes, so the gzip part's base64 is unchanged), so every compressed log starts with `MTEVENTLOG//` and the whole string is plain base64. `compressEventLog` goes rows → columns → JSON → gzip → base64, behind the marker; `decompressEventLog` reverses it and throws without the marker. The column layout is internal to the codec (`@monkeytype/event-log/compress`, rule 9; its schema `ColumnEventLogSchema` is in `@monkeytype/schemas/event-log`). The "copy event log" command copies a `CompressedEventLog`; the viewer's paste box takes one or a plain `EventLog` JSON.
6. Shape: `{ version: 1, context, types, deltaCentiMs, keydown, keyup, timer, input, composition }`:
   - `types`: a char per event, in order (`d` keydown, `u` keyup, `t` timer, `i` input, `c` composition),
   - `deltaCentiMs`: an integer per event, in hundredths of a millisecond (the precision `testMs` already has: it is `roundTo2`'d), the time since the **previous event**; the first event's is since test start (`testMs` 0), so it can be negative (a pre-start keydown). Deserializing is a running sum from 0, divided by 100, which restores the exact `testMs`,
   - per type, one array per data field over that type's events, `null` where an event lacks the field. Decompressing checks every column's length and validates the rebuilt events with the row schema.
   Why: every field name is written once instead of once per event, and deltas between events repeat constantly where absolute timestamps never do. Measured on one 1906-event log: 14.9 KB gzipped as rows with `testMs`, 5.1 KB as columns (8.8 KB with `testMs` columns).
7. Gzipped by the client (`CompressionStream("gzip")`), base64 only in transit: the request body and the admin response are JSON, so they carry the string. The server base64-decodes the whole string and stores the bytes, marker included (9 bytes, so a stored log identifies itself; base64 writes 3 bytes as 4 chars, a third bigger), and base64-encodes them when returning it. The marker says what the string or bytes are; inside, the shape is identified by `version`. Rejected: a text prefix that isn't base64 (`MTCEL_`, `MTEL_`: stripped before decoding, not in the bytes), base64url (allows `_`/`-` markers, but non-standard), markers whose length isn't a multiple of 4 chars (shift the gzip part's bits).
8. Rejected alternatives, for the record: plain row objects (~5–40 GB, fine at this volume but no reason to skip a free gzip), rows with only `testMs` as deltas (readable by eye, but twice the columns' size), brotli (~35% smaller but needs a server re-encode as browsers can't produce it), msgpack, zstd with a trained dictionary (≤8%, logs are too large for a dictionary to help), mongo's own block compression on plain objects (~20 KB per log, larger than gzip, and full-size in the WiredTiger cache).

### Shared code

9. Schemas, and types inferred from them, live in `@monkeytype/schemas/event-log`: the event and context schemas, `EventLogSchema`, `ColumnEventLogSchema`, the input type schemas, `CompressedEventLogSchema` (the marker then base64; the public backend never decompresses it), and the constants they're built from (`EVENT_LOG_VERSION`, `COMPRESSED_EVENT_LOG_PREFIX`, `SavedEventLogSlotSchema`, which the configuration and the admin contract use). `Keycode` is in `@monkeytype/schemas/keys`. Functions live in the `@monkeytype/event-log` package: `compress` (`compressEventLog`, `decompressEventLog`, `isCompressedEventLog`: a marker check, a type guard) and `util` (`getSavedEventLogSlot`, rules 1–4: the slot or undefined, shared by client and server so they can't disagree; it takes `funboxCanGetPb` from the caller). The codec uses Web APIs only (`CompressionStream`, `DecompressionStream`, `atob`/`btoa`), so the browser and the anticheat run the same code. The frontend keeps the live log's `ms` event types (`test/engine/events/types.ts`), the `Keycode` keymaps (`constants/keys.ts`) and `isSupportedInputType` (`test/engine/input-type.ts`).
   Used by the frontend (eligibility, the codec), the backend (eligibility, the marker, the request and admin response schemas) and the anticheat (the codec). The stats functions are in the same package (rule 11).
10. Delete the leftover untracked `packages/test-events-codec/` (June build output only, no source in git). Done.
11. The pure stats functions (`stats.ts`, `helpers.ts`, `timing-stats.ts`) moved to `@monkeytype/event-log` on master ahead of this work, for the anticheat follow-up to recompute results from a log.

### Upload

12. `AddResultRequestSchema` (`packages/contracts/src/results.ts`) gains `eventLog?: CompressedEventLog` (`CompressedEventLogSchema`: the marker then base64, else a 422), **beside** `result`, so the result hash (`objectHash(result)`) is unaffected.
13. The client attaches it to **every** qualifying result (rule 1–2 with `enabled`), not just ones that beat the user's snapshot PB. The client can't know the saved log's wpm (eg. a PB set before this feature has no saved log), so the server decides whether to keep it.
14. The client reads `enabled`, `minWpm` and `keys` from the configuration it already fetches, and checks them with the shared `getSavedEventLogSlot`.
15. Body size: keep express's default 100 KB `json()` limit (`backend/src/app.ts`). Measured worst case: ~47 KB at 250 wpm, ~54 KB at 300; the limit is reached at ~580 wpm on synthetic logs (~480–530 for real, messier logs), far above the human time 60 record.

### Server: add result

16. Validation happens before any write, in this order relative to the existing checks:
    - a qualifying result (rules 1–3) with no `eventLog`, while `required` is on → reject `464 MISSING_KEY_DATA` with "Event log required"; while it's off, the result is saved without a log,
    - otherwise, when a qualifying result has a log, the backend decompresses it (an unreadable log rejects `463 RESULT_DATA_INVALID` with "Event log invalid", logging `result_validation_error_event_log`) and passes it to anticheat validation, `validateResult(completedEvent, { …, eventLog })` (in `AnticheatModule`, `@monkeytype/schemas/anticheat`), the call every result goes through; the backend writes its verdict's `logs` → `pass: false` rejects `463` with "Result data doesn't make sense", whatever `required` is. A log sent with a non-qualifying result (or with `enabled` off) is ignored: neither validated nor stored. No autoban (unlike bot detection, `detectBot`): new checks will have false positives at first; revisit once trusted.
    - The same log also feeds the bot check (`needsBotCheck`, `@monkeytype/event-log/util`: time tests under 121 s, i.e. up to time 120 with slack for its measured duration, above 130 wpm, from an unverified user on the leaderboards; the client sends the log for every `needsBotCheck` result). Such a result without a log, or whose log has no keypresses, is rejected `464` with "Missing key data"; after validation passed, the backend passes `getKeypressSpacing` / `getKeypressDurations` of the log to anticheat bot detection, `detectBot`, and a failing verdict autobans. One upload serves both: decompressed once.
17. Readability checks (compressed and decompressed size caps as a zip-bomb guard, gunzip, JSON, columns and events) are the shared `decompressEventLog` (see rule 9), run by the backend; content checks live in anticheat. The public stub (`backend/src/anticheat/index.ts`) has `validateResult` returning `{ pass: true, logs: [] }`, so dev and self-hosted setups store without content checks.
18. Writes: insert the result first, then conditionally upsert the saved event log with the result's id. If the log write fails (a DB error), log the error and still return success: the result is saved without a saved log. With `required` on, validation already ran, so this is the only way a qualifying result ends up without one.
19. No new status codes: rejections reuse `464 MISSING_KEY_DATA` and `463 RESULT_DATA_INVALID`, with their own messages.

### Storage

20. Separate collection `eventLogs`, not the user document: `getUser` (`backend/src/dal/user.ts`) loads full user documents unprojected from 7 call sites, mongo caches the whole document even with a projection, and every result save rewrites the user document.
21. Document: `{ _id, uid, slot, wpm, resultId, eventLog: Binary }`, unique index on `{ uid, slot }`. The rest of the metadata is the result's, read through `resultId`; `wpm` is kept for the conditional upsert (rule 22). Results are only deleted with all of a user's saved logs (reset, account deletion), so `resultId` always resolves. `eventLog` holds the upload base64-decoded: the marker bytes then the gzip bytes.
22. Replace rule as a single conditional upsert: match `{ uid, slot, wpm: { $lt: newWpm } }`, insert when none exists. A duplicate-key error means a log already exists: usually equal or faster ("not faster", not an error), but a concurrent slower one may have just been inserted, so it retries once as a plain conditional update (no upsert).

### Lifecycle

23. Delete the user's saved event logs on account deletion (`services/user-deletion`), account reset (`resetUser`) and personal best clear (`clearPb`).
24. Keep them on bans (admins may need them as evidence) and on `clearTagPb`.

### Admin read

25. `GET /admin/eventLogs?uid=…&slot=…` (`uid` required; `slot` optional, default `time60`: a query, not a path, since a uid alone doesn't identify a log), behind the same protection as the other `backend/src/api/routes/admin.ts` routes. (Since the new admin panel, this endpoint is gone: the log is `eventLog: { slot, data }` in `GET /admin/users/:uid/results/:resultId`, `null` for a result without one; 404 only when the result doesn't exist.) Returns the metadata (`wpm`, `acc`, `timestamp`, `language`, `punctuation`, `numbers`, read from the result) and the `CompressedEventLog` (base64 of the stored bytes), ready to paste into the event log viewer, which decompresses it. 404 when there is none. The backend doesn't decompress, so it needs no zip-bomb guard here. A stored log without the marker (only one saved before it existed) returns a 500 "Saved event log has no marker".

### Frontend

26. `compressEventLog` the log at save time when the result qualifies, send it with the result.
27. 463 and 464 are already on the no-retry list (retrying sends the same log). The list and the message rewrites moved from `test-logic.ts` into `frontend/src/ts/test/result-save-failure.ts` (`describeSaveFailure`), to be testable.
28. Rewrite their messages, matched on the server's message as the "Old key data format" one is:
    - "Event log required": "Event log missing. Please refresh the page to download the new update. If the problem persists, please contact support."
    - "Event log invalid": "Your test's event log failed validation, so this result couldn't be saved. If this keeps happening, please contact support."

## Testing

- `@monkeytype/event-log` `compress`: compress → decompress deep-equals the log (including a negative first `testMs`, composition and timer events, every optional flag) and starts with `MTEVENTLOG//`, decoding to the marker bytes then `1f 8b`; `deltaCentiMs` is always an integer; a char per event and a column per field with `null` where absent; rejects a string without the marker, the row format, mismatched column lengths and invalid rebuilt events; non-gzip bytes, non-JSON, gzip past `MAX_COMPRESSED_EVENT_LOG_BYTES` and output past `MAX_DECOMPRESSED_EVENT_LOG_BYTES` (a zip bomb, stopped while streaming: about the cap is produced, not the whole bomb) each throw naming the step.
- `@monkeytype/event-log` `util`: `getSavedEventLogSlot` accepts and rejects per rules 1–3, and picks the first matching key.
- Backend add-result (existing controller tests): qualifying result without a log → 464 while `required`, saved without one while not; stub `validateResult` mocked to `pass: false` → 463 with its logs written and nothing written (also while not `required`); below threshold, non-time-60, not PB-eligible or `enabled: false` → no log required and none stored; log write failure still returns 200 with the result saved; a log without the `MTEVENTLOG//` marker → 422; the stored bytes are the whole upload, base64 decoded. Faster/slower/equal replacement is covered by the DAL tests.
- DAL (integration, needs Docker): conditional upsert, tie keeps the older log, concurrent logs keep the fastest; `deleteAll` deletes only the user's. Lifecycle deletes (user deletion, reset, `clearPb`; nothing on `clearTagPb`) are covered by the user controller tests.
- Admin endpoint: returns the stored bytes as a `CompressedEventLog`; 404 when none; 500 for stored bytes without the marker; rejects non-admins.
- Frontend: the upload is a `CompressedEventLog` that decompresses back to the log for a qualifying result, and absent for a non-qualifying one or before the configuration loaded; the two event log rejections are not retried and show the rewritten messages. (Not covered: that `saveResult` puts the upload in the request body; the browser check does.)
- Browser check: a 130+ time 60 result in dev (lower `minWpm` in the dev configuration to test at a normal speed), then fetch it through the admin endpoint and load it in the event log viewer.

## Out of scope

- The actual event log checks inside `validateResult` (private module, see `backend/src/anticheat/private/EVENT_LOG_PLAN.md`).
- Any user-facing read of the saved event log, and the admin panel UI itself.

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
