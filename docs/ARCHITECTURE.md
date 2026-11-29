# BeaverType analysis architecture

See also: VISION.md (coming in the frontend PR).

Status: **raw log v1 is locked** (approved 2026-11-28). Everything else here is a draft that can change.

## Pipeline

```
raw keystroke log  →  aligned keystrokes  →  mergeable stats  →  skill model  →  goal simulation  →  views
(immutable)           (derived)               (per user)         (per user)        (per goal)          report · roadmap · drills · fatigue
```

## Principles

1. **Raw logs are the source of truth.** Immutable and versioned. Everything else is derived and can be recomputed for all history when the model improves.
2. **Capture everything the browser gives us; store nothing derivable.** Missing data can never be recovered; derived fields (polling rate, rollover, errors) are computed, not stored.
3. **One pure TypeScript analysis package, no I/O.** The same code runs in the browser (instant feedback, works without an account), in the Worker (stores aggregates) and in batch jobs (population priors, research).
4. **Mergeable statistics.** Updating a user is one small write per test; the population prior is the sum of users' stats, computed by a cron job. Fits D1's free tier.
5. **Goal-relative, with uncertainty, traceable.** Every number is measured against the user's goal test, carries an error bar, and links to the keystrokes behind it.
6. **Diagnosis is not prescription.** We measure what is slow. A drill is promised to help only after experiments show it does.
7. **Privacy in layers.** Raw logs live in the browser (IndexedDB) by default; uploading them is opt-in and deletable (one prefix per user). Keystroke timing can identify a person.

## Raw keystroke log v1 (locked)

One gzipped JSON file per test. R2 key: `logs/{userId}/{yyyy-mm}/{testId}.json.gz`. `testId` is the result's own id (the 24 hex char `results.id`).

```jsonc
{
  "v": 1,
  "testId": "6b0bb5c2c84887812381d504", "startedAt": 1795900000000, "app": "0.1.0",
  "goal": { "mode": "words", "length": 10, "wordlist": "english",
            "wordlistHash": "a1b2…", "punctuation": false, "numbers": false },
  "target": "the end",                                   // exact text shown
  "clock": "event.timeStamp",
  "t": [0, 48.3, 91.7, 140.2, 186.9, 231.4, 279.0],      // press time, ms since first key, 0.1 ms
  "d": [62.1, 55.4, 70.8, 58.0, 49.6, 66.3, 60.2],       // hold time (release − press); null if unseen
  "c": ["KeyT","KeyH","KeyE","Space","KeyE","KeyN","KeyD"], // KeyboardEvent.code (physical key)
  "k": ["t","h","e"," ","e","n","d"]                     // KeyboardEvent.key (incl. "Backspace", "Shift")
}
```

- Every press and release is recorded, including modifiers and Backspace. Auto-repeat events are dropped.
- **Physical key and character are both kept:** the physical key drives finger/reach analysis and works across layouts (Colemak, Dvorak); the character is aligned with the target for correctness; together they reveal the layout, which Shift hand was used, and whether a mistake was a neighbouring-key (motor) error or an ordering error (`teh`).
- Size: about 0.5 KB per 10-word test, about 10 KB per 60 s test at 235 wpm.
- Limits: the browser cannot see which finger was used (needs the webcam research track), and timestamps are quantized by USB polling and the browser timer (Chrome 0.1 ms, Firefox 1 ms).

## Derived data (draft)

```ts
type Goal = { mode: "words" | "time"; length: number; wordlist: string; layout: string; targetWpm?: number };

type Keystroke = {
  from: string; to: string; ctx: string;     // previous key, this key, 2-key context (physical codes)
  iki: number; hold: number; overlap: number; // time since previous press, hold time, rollover
  err?: "sub" | "ins" | "skip" | "transpose" | "neighbour";
  boundary: boolean;                          // crosses a word boundary
  chunk?: string;                             // candidate chunk (BPE token) this key belongs to
};

// Sufficient statistics per feature (key pair, finger pair, row jump, boundary, chunk…); mergeable.
type Stats = Record<FeatureKey, { n: number; sumLog: number; sumLog2: number; errs: number }>;
```

## Core functions (draft)

```ts
align(log: KeystrokeLog): Keystroke[]
accumulate(s: Stats, ks: Keystroke[]): Stats
merge(a: Stats, b: Stats): Stats
fit(s: Stats, prior: Stats): SkillModel                       // hierarchical shrinkage toward the prior
simulate(m: SkillModel, g: Goal, n: number): { wpm: Dist; pHitTarget: number }
attribute(m: SkillModel, bench: SkillModel, g: Goal): { feature: FeatureKey; wpmDelta: Dist; examples: Ref[] }[]
pickText(m: SkillModel, g: Goal, purpose: "measure" | "train"): string[]
fatigue(session: TestResult[], m: SkillModel): "ok" | "slowing" | "break"
```

## Two levels of analysis

- **Key transitions** (physical, shared by everyone on a layout): where time and errors are measured. English 200 has 192 in-word letter pairs and 480 word-boundary pairs.
- **Chunks** (personal): candidate tokens from byte-pair encoding of the word list (about 114 for English 200, starting `er, th, in, an, ou…`); a user's timing decides which are automated (fast and steady inside, pauses only at edges). Drills turn frequent un-automated tokens into chunks.

## Sparse data

50 ten-word tests give about 2,500 transitions over about 670 types, under 4 samples each. The model pools similar transitions (same finger pair, hand, row jump) and the population prior until a user has enough data; assessments pick words that fill the gaps.

## Data sources for priors

- Aalto "136M keystrokes" (Dhakal et al., CHI 2018; TypingMaster.com transcription test, 168k typists, mostly ~50 wpm): priors on physical transition difficulty. License must be checked before use.
- BeaverType's own opt-in uploads, especially from fast typists: the only source for the elite tail.

## Open questions

- Exact feature set and prior structure for `fit`.
- Fatigue model: thresholds, minimum session data.
- Experiment framework for proving drills work (phase 3).
