# BeaverType analysis architecture

See also: [VISION.md](./VISION.md).

Status: **raw log v1.1 is locked** (supersedes v1). Everything else here is a draft that can change.

## Pipeline

```
raw keystroke log  →  aligned keystrokes  →  windowed mergeable stats  →  attribution / skill model  →  views
(immutable, v1.1)     (derived, client)       (per user, ISO-week)        (Tier 1 self-ceiling → …)     diagnostics · trace · drills
```

## Principles

1. **Raw logs are the source of truth.** Immutable and versioned. Everything else is derived and can be recomputed for all history when the model improves.
2. **Capture everything the browser gives us; store nothing derivable.** Missing data can never be recovered; derived fields (polling quantum, rollover, flight time, errors, recovery cost) are computed, not stored.
3. **One pure TypeScript analysis package (`@monkeytype/analysis`), no I/O.** Zero runtime dependencies. Runs identically in the browser (instant local-first diagnostics, works without an account, avoids Cloudflare Workers' 10 ms CPU cap), in Vitest, and in batch jobs.
4. **Windowed mergeable statistics.** Updating a user's stats is an associative, commutative merge into ISO-week buckets with exponential recency decay (default 4-week half-life) rather than unweighted forever-cumulative sums. Fits D1's free tier.
5. **Goal-relative, with uncertainty, traceable.** Every number is measured against the user's goal test, carries a sample-size confidence indicator / uncertainty band, and links directly back to the raw keystroke trace behind it.
6. **Diagnosis is not prescription.** We measure what is slow and error-prone. A drill is promised to help only after experiments show it does.
7. **Privacy in layers.** Signed-out sessions keep raw logs strictly local in the browser (IndexedDB) with zero cloud requests. Signed-in accounts automatically sync captured logs (both completed and aborted runs) in gzipped session batches under an isolated R2 prefix per user (`logs/{userId}/`), with a one-time consent prompt before uploading any pre-existing local logs recorded prior to sign-in. Cloud logs can be deleted anytime via the standalone delete control or automatically on account reset/delete. Keystroke timing can identify a person.

## Raw keystroke log v1.1 (locked)

Immutable, versioned JSON per test (completed or aborted with ≥3 keys).

- **Local storage (Phase 1a):** IndexedDB in the browser, storing both completed and aborted runs (≥3 keys, capturing word-1 cold-start swaps like `teh` + `Tab`) along with per-log sync metadata (`pending` / `synced` / `local-only` / `awaiting-consent`).
- **Cloud storage (Phase 1b, automatic when signed in):** Gzipped session batches of completed and aborted runs stored in Cloudflare R2 (`BLOBS`) under `logs/{userId}/{yyyy-mm}/{batchId}.json.gz` (payload: `{ v: "1.1", batchId, uploadedAt, logs: RawLogV1_1[] }`), plus synced goals at `logs/{userId}/goals.json` (`{ updatedAt, activeGoalId?, goals }`). Pre-existing signed-out local logs prompt once on sign-in before uploading ("Upload local logs" vs "Keep local only"). Batching keeps R2 Class A ops low (~10–20 ops/day even at 500 restarts/day) with zero D1 scans.

```jsonc
{
  "v": "1.1",
  "logId": "01JDM8Z6N3K8Q7M4W2P9V1X0AB",               // client-generated ULID
  "resultId": "6b0bb5c2c84887812381d504",               // optional; present when a completed test has a saved result
  "aborted": false,                                     // true for aborted/restarted runs (≥3 keys)
  "abortedAt": 1420.5,                                  // optional; ms since first keydown when abort/Tab/Esc triggered
  "startedAt": 1795900000000,                           // epoch ms
  "appVersion": "26.43.0",
  "clock": "event.timeStamp",                           // always event.timeStamp, never performance.now()
  "previewMs": 412.5,                                   // ms from words rendered to first keypress
  "platform": "mac",                                    // "mac" | "win" | "linux" | "other"
  "settings": {
    "stopOnError": "off",                               // string | boolean
    "blindMode": false,
    "lazyMode": false,
    "emulatedLayout": null,                             // string | null
    "source": "free"                                    // "free" | "assessment" | "drill"
  },
  "goal": {
    "id": "goal_words10_pb",                            // optional; users may track multiple goals
    "mode": "words",
    "mode2": 10,
    "language": "english",
    "wordlistHash": "a1b2…",                            // optional
    "punctuation": false,
    "numbers": false,
    "layout": "qwerty",
    "targetWpm": 240,
    "kind": "peak"                                      // "peak" (PB) | "sustained"
  },
  "target": "the end now later",                        // exact target shown (incl. ≥2 lookahead words past last attempted)
  "events": [
    { "t": 0.0,   "d": 62.1, "code": "KeyT",  "key": "t" },
    { "t": 48.3,  "d": 55.4, "code": "KeyH",  "key": "h" },
    { "t": 91.7,  "d": 70.8, "code": "KeyE",  "key": "e" },
    { "t": 140.2, "d": 58.0, "code": "Space", "key": " " },
    { "t": 186.9, "d": 49.6, "code": "KeyE",  "key": "e" },
    { "t": 231.4, "d": 66.3, "code": "KeyN",  "key": "n" },
    { "t": 279.0, "d": null, "code": "KeyD",  "key": "d" } // null if keyup still unseen after ~100–250 ms tail wait
  ],
  "adaptive": {                                         // optional (additive); absent = plain "free" run
    "kind": "adaptive",                                 // "adaptive" | "probe"
    "policyVersion": "d1.0",
    "p": 0.4,                                           // exact per-word roll probability (0 on probes; for off-policy/IPS)
    "targets": ["th", "␣e", "e␣"]                       // optional
  }
}
```

### Capture invariants (v1.1)

- **Clock & hold resolution:** Press time `t` (ms since first keydown) and hold duration `d` (`keyup.timeStamp - keydown.timeStamp`) are recorded at 0.1 ms resolution directly from `event.timeStamp` — never `performance.now()`, never fabricated keyups. After test end **and after abort**, the capture listener waits ~100–250 ms in the background for trailing held keys to release; if a key is still held (or its `keyup` is never observed), `d` is `null`. Downstream analysis excludes `d === null` only from hold/overlap/flight denominators, never from IKI, alignment, or error counts.
- **Events captured & auto-repeat rule:** Every press and release is recorded, including `Backspace` and modifiers (`Shift`, `Alt`, `Control`, `Meta`). Auto-repeat events (`event.repeat === true`) are dropped **for regular and modifier keys only — NEVER for `Backspace`** (holding `Backspace` deletes multiple characters, so dropping repeated `Backspace` events permanently desyncs replay alignment; optional `repeat: true` may be recorded on repeated `Backspace` events).
- **Physical key and produced character are both kept:** `code` (`KeyboardEvent.code`) is the physical key (for finger/reach geometry across layouts); `key` is the produced character (post-emulation character when `emulatedLayout` is active) used to align against `target`. Together they reveal layout, Shift hand, and motor vs ordering errors.
- **Timed & aborted target lookahead rule:** In timed and aborted tests, keep **at least 2 lookahead words past the last attempted word** in `target` (never hard-truncate right at the last typed word) so word-boundary transpositions right at timeout or abort are recognized rather than misclassified as random substitutions. `align()` never scores unreached lookahead words as skips.
- **Platform:** Recorded explicitly (`"mac" | "win" | "linux" | "other"`) for deterministic word-delete alignment (`Alt+Backspace` on `mac`, `Ctrl+Backspace` on `win`/`linux`).
- **Aborted runs:** Runs aborted or restarted after **≥3 keys** are captured (`aborted: true`, optional `abortedAt` timestamp from the Tab/Esc/abort trigger, `resultId` omitted, same ~100–250 ms post-abort keyup grace window) because fast typists disproportionately abort runs containing word-1 swaps (`teh` + `Tab`) or slow starts; excluding them biases bottleneck attribution. Signed-out runs stay local-only; signed-in accounts sync both completed and aborted runs in session batches.
- **Multiple goals:** `goal` is a structured reference distinguishing `"peak"` (PB) vs `"sustained"` goals so a user can track multiple training targets independently.
- **Size & limits:** About 0.5–1 KB gzipped per 10-word test, ~10 KB per 60 s test at 235 WPM. The browser cannot observe which physical finger pressed a key, and timestamps are quantized by USB polling and the browser timer (Chrome 0.1 ms, Firefox 1 ms).

## Client-side compute & derived data (draft)

`align()` and `accumulate()` run **client-side** in the browser via `@monkeytype/analysis`. This delivers instant local diagnostics (including without an account and on aborted runs) and keeps analysis completely outside Cloudflare Workers' 10 ms CPU cap.

```ts
type AlignedKeystroke = {
  eventIndex: number;
  t: number;
  d: number | null;
  code: string;
  key: string;
  kind: "char" | "backspace" | "word_delete" | "modifier" | "other";
  ikiMs: number | null;        // may be 0 on same-poll-tick chords
  overlapMs: number | null;    // prev.d != null ? prev.d - ikiMs : null
  flightMs: number | null;     // prev.d != null ? ikiMs - prev.d : null
  targetPos: number | null;
  expected: string | null;
  transition: string | null;   // e.g. "th", "␣t", "e␣"
  isWordBoundary: boolean;
  error: "sub" | "ins" | "extra" | "skip" | "transpose" | "skipped_space" | null;
  omittedChar: string | null;   // omitted target char on "skip" / "skipped_space"
  bridgeIkiMs: number | null;   // IKI bridging across an omitted char (distinguishes dropped vs unactuated key)
  intraSwapIkiMs: number | null; // t(second) - t(first) on adjacent transpositions
  transposeCause: "a_late" | "b_early" | "ambiguous" | null; // whether target 'a' arrived late or 'b' arrived early
  errRecoveryMs: number | null; // error press → recovery complete, attributed to triggering transition
  isRecovery: boolean;
  wasDeleted: boolean;
};
```

Replay fidelity in `align()`:
- Pure modifiers (`Shift`, `Alt`, `Control`, `Meta`, `AltGraph`, `CapsLock`) live on a parallel active-modifier track and never pollute letter-to-letter `ikiMs`.
- Monkeytype Space cursor rules are preserved: `Space` at char 0 of a word is a true no-op (does not advance cursor or push onto the edit buffer), mid-word `Space` jumps to the next word, and `stopOnError: "letter"` / `true` does not advance on wrong keys.
- Missing hold durations (`d === null`) are excluded **only** from hold/overlap/flight denominators, never from IKI, alignment, or error counts.

### Windowed mergeable `Stats`

Rather than unweighted forever-cumulative sums, `WindowedStats` groups sufficient statistics into **ISO-week buckets** (`"YYYY-Www"`), combined with exponential recency decay (default half-life: 4 weeks) at query time.

Each transition in a weekly bucket stores commutative, associative sufficient statistics:

- `n`: non-paused, non-recovery attempt count
- `nZeroIki`: count of USB/browser poll-frame ties (`ikiMs === 0`)
- `ikiLogN`, `sumLogIki`, `sumLogIki2`: log-IKI moments — **`ikiMs > 0` is strictly guarded before `Math.log(ikiMs)`** because high-speed same-poll-tick chords yield `ikiMs === 0` (which would otherwise poison moments with `-Infinity` / `NaN`)
- `sumIkiMs`: raw non-paused IKI sum (includes `ikiMs === 0`)
- `rolloverCount`, `rolloverN`: rollover frequency (`overlapMs > 0`, denominator excludes `d === null`)
- `sumFlightMs`, `flightN`: flight-time moments (`flightMs = ikiMs - prev.d`, denominator excludes `d === null`)
- `errs`, `nTrans`, `nOmit`, `errRecoveryMs`, `errRecoveryN`: total errors, transposition count, omission count, and total/count of error-recovery durations
- `isWordBoundary`: intra-word vs word-boundary tag

Each weekly bucket also tracks run metadata (completed/aborted test counts, total keystrokes, active typing ms, `previewMs` moments, and a mergeable polling-quantum hit histogram). Outlier pauses (above `2.5 × log median IKI`, clamped to `[250 ms, 2000 ms]`) are filtered before accumulating timing moments so distractions do not distort transition means while genuine slow transitions are preserved.

## Core functions (`@monkeytype/analysis`)

```ts
// Phase 1a (implemented)
validateRawLogV1_1(input: unknown): ValidationResult<RawLogV1_1>
parseRawLogV1_1(input: unknown): RawLogV1_1
align(log: RawLogV1_1): AlignedLog
createEmptyStats(): WindowedStats
accumulate(aligned: AlignedLog, existing?: WindowedStats, options?: AccumulateOptions): WindowedStats
mergeStats(a: WindowedStats, b: WindowedStats): WindowedStats
collapseWindowedStats(stats: WindowedStats, options?: CollapseOptions): CollapsedStats
attribute(stats: WindowedStats, goal?: GoalSpec, options?: AttributeOptions): OverallDiagnostics

// Future phases (draft)
fit(stats: WindowedStats, prior: WindowedStats): SkillModel
simulate(model: SkillModel, goal: GoalSpec, n: number): { wpm: Dist; pHitTarget: number }
pickText(model: SkillModel, goal: GoalSpec, purpose: "measure" | "train"): string[]
fatigue(session: TestResult[], model: SkillModel): "ok" | "slowing" | "break"
```

## Tier 1 self-ceiling attribution (Phase 1a)

Day-1 attribution (`attribute()`) requires **zero external priors, zero tokenizing/chunks, and zero prescribed fingering**:

1. **Outcome-first biomechanical classification:** Transitions are grouped into descriptive biomechanical classes (`hand-alt` / IND, `same-hand-roll` / SHR, `same-finger` / SFB, `word-boundary`, `other`). When a transition has sufficient clean overlap and flight-time observations (`rolloverN >= 10` & `flightN >= 10`) and the user's typing exhibits rollover separation, its class is inferred **empirically from the user's own rollover ratio and flight time** (capturing alt-fingering and non-QWERTY layouts without prescribed fingering). QWERTY geometry is used only as a fallback for sparse pairs, and `"other"` falls back to the user's overall ceiling.
2. Each class's benchmark ceiling is the **user's own 10th-percentile fastest `E[IKI]`** within that class (with safe fallback to the overall 10th percentile when sample counts are small).
3. Each transition's effective cost prices both speed and error-recovery penalty:
   `effectiveCostMs = E[IKI] + P(err) * E[recoveryMs]`
4. Excess cost over the self-ceiling (`max(0, effectiveCostMs - ceilingMs)`) is weighted by transition frequency (goal wordlist frequency when supplied, else empirical frequency in the user's logs) and converted to **estimated WPM gain** and **ms/word saved**.
5. Output splits **intra-word** vs **word-boundary** bottleneck share and attaches an explicit confidence indicator (`low` / `medium` / `high`) plus wide uncertainty bounds when sample counts are small — never hiding results after 3–5 tests.

## Cloud sync endpoints (Phase 1b)

All endpoints require Firebase Bearer authentication and are strictly scoped to the authenticated `uid` (no `align()` or `accumulate()` ever runs in the Worker):

- `POST /keystroke-logs/batches` — Accepts gzipped (`Content-Encoding: gzip`) or plain JSON batch payload (`≤ 2 MB` compressed, `≤ 200` logs), runs fast structural validation, gzips if needed, and idempotently writes `logs/{uid}/{yyyy-mm}/{batchId}.json.gz`.
- `GET /keystroke-logs/batches` — Paginated R2 prefix list under `logs/{uid}/` (excluding `goals.json`), returning `{ batches: [{ batchId, month, size, uploadedAt }], cursor? }`.
- `GET /keystroke-logs/batches/:month/:batchId` — Strictly validates `month` (`YYYY-MM`) and `batchId` (ULID) and streams the R2 object back (`Content-Encoding: gzip` when accepted, else decompressed JSON).
- `DELETE /keystroke-logs` — Purges all objects under `logs/{uid}/` in paginated R2 delete batches (`purgeUserKeystrokeLogs`). Also invoked automatically on `users.delete` and `users.reset`.
- `GET /keystroke-logs/goals` & `PUT /keystroke-logs/goals` — Reads/writes `logs/{uid}/goals.json` (max 50 goals, synced via last-write-wins on `updatedAt`).

## Future phases (draft)

- **Phase 1b (implemented):** Batched R2 sync of completed + aborted logs (`logs/{userId}/{yyyy-mm}/{batchId}.json.gz`), synced goals (`logs/{userId}/goals.json`), one-time consent for pre-sign-in local logs, multi-device pull, and full R2 deletion on revoke / account reset / account delete.
- **Phase 2 Draft 1 (engine in `@monkeytype/analysis/src/adaptive`):** Invisible adaptive word selection. Per goal, a sticky session lock picks `"adaptive"` (each word rolls `p = 0.40` to come from 2–4 bottleneck transitions, incl. `␣c` / `c␣` boundaries) or a uniform `"probe"` (cold start < 5 completed tests, ~20% thereafter). The word-length distribution is identical either way, so every test stays leaderboard/PB-eligible. Aborts never re-roll the lock; completion, goal change, or 30 min idle do. Quiet cross-session milestones (≥ 6 h apart, ≥ 10% cost drop, ≥ +0.5 goal WPM, max 1/session). Logs carry `adaptive`; results carry `data.adaptiveKind`. Knobs live in `DEFAULT_ADAPTIVE_POLICY`.
- **Phase 2+ (population priors & chunks):** Hierarchical shrinkage toward opt-in BeaverType population priors (and potentially Aalto "136M keystrokes", Dhakal et al., CHI 2018, pending license check), candidate BPE chunks, goal Monte Carlo simulation, and fatigue detection.
- **Phase 3 (drills & experiments):** Targeted drills backed by controlled experiments proving WPM/hour improvement.

## Open questions

- Exact hierarchical prior structure for Phase 2 `fit()`.
- Fatigue model thresholds and minimum session window.
- Experiment framework for proving drills work (Phase 3).
