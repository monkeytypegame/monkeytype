# layoutfluid focus-loss — diagnosis notes

Working file (scratch): trace of the debugging session for the layoutfluid
focus-loss bug. Delete or promote when the work is done.

## Bug

15s time test + `layoutfluid` funbox: every 5s the layout switches and the
typing area loses focus — the user cannot keep typing.

Repro (harness): `renderTestPage({ config: { mode: "time", time: 15,
funbox: ["layoutfluid"], customLayoutfluid: ["qwerty", "dvorak", "colemak"] } })`,
focus `#wordsInput`, `page.advance(5000)` → `document.activeElement` becomes
`body` while `#wordsInput` is the **same DOM node**.

## Confirmed mechanics

- `#typingTest` (the whole TestPage root fragment) is **removed and
  re-inserted** into its parent on each layout switch. Node move, not a
  component remount (TestPage body-run delta: 0, restart count unchanged).
- Solid's wipe: `cleanChildren` (solid-js/web dist dev.js:648) runs with
  `marker === undefined` → `parent.textContent = ""` → same nodes re-appended
  via `insertExpression` render effect.
- Trigger isolated: a **raw** `setConfigStore("keymapLayout", ...)` write
  reproduces the wipe; raw writes to `layout` or `keymapStyle` do not.
  (`setConfig` side effects ruled out by writing the store directly.)

## Ruled out

| Suspect | Result |
|---|---|
| TestPage remount / restart | No — body runs +0, restart count unchanged |
| Keymap component (any mode) | No — wipes with `keymapMode` off / next / react, and with **no funbox at all** |
| Global CatchBoundary / ErrorBoundary | No — wipes with `disableGlobalCatchBoundary: true` |
| `keymapLayoutObject` resource clearing | No — stays `loaded` across the change |
| `<MonkeyPower />` | No — hiding it does not stop the wipe |
| `layout` / `keymapStyle` config keys | No — only `keymapLayout` triggers |

## Root cause

Reactive chain, all in the tree above TestPage's DOM:

1. `getKeymapLayout` memo (`src/ts/states/test.ts` ~line 219) reads
   `getConfig.keymapLayout` (plus `layout` only when `overrideSync`,
   `funbox` for `layout_mirror`).
2. That memo is the **dynamic source** of the `keymapLayoutObject` resource
   (`useResourceWithPromise`, `states/test.ts` ~line 290).
3. `keymapLayout` change → memo re-runs → **resource refetch** (pending
   window while `getLayout()` resolves).
4. `getKeymapLookFromConfig()` (`src/ts/components/pages/test/keymap-look.ts`)
   did a **suspending** read: `const layout = keymapLayoutObject();`
5. A suspending read of a refreshing resource inside the router's
   `<Suspense>` **flips the boundary to fallback** → the whole page subtree
   (including `#typingTest`) detaches and re-attaches → the focused
   `#wordsInput` is moved → jsdom/browser blurs it.

Proof: wrapping the `getKeymapLayout` memo body in `untrack` stopped the wipe;
the wipe stack captured at the `textContent` setter shows
`cleanChildren → insertExpression → render effect → runUserEffects`.

## Fix (applied)

- `frontend/src/ts/components/pages/test/keymap-look.ts`:
  `keymapLayoutObject()` → `keymapLayoutObject.latest` (non-suspending read;
  suspends only on the very first load, which is fine — the page is in its
  initial Suspense state anyway). Comment added explaining why.
- `frontend/src/ts/hooks/useResourceWithPromise.ts`: return type widened from
  `() => TData | undefined` to `Resource<TData>` so callers can pick a
  suspending call or `.latest` read.

Both `.latest` semantics verified:
- Initial load: `read()` → suspends (same as before).
- Refetch: `value()` → no suspend, keymap shows old layout until fetch
  completes, then updates (keymap rows did update qwerty→dvorak in the test).
- Error: `throw err` (same as before).

## Verification

- New regression test:
  `frontend/__tests__/components/pages/test/layoutfluid.page-spec.tsx`
  — asserts across both switches (t=5s, t=10s): `#typingTest` same node,
  connected, `#wordsInput` same node, connected, `document.activeElement`
  stays the input, keymap text shows the new layout, and typing continues.
- Red/green confirmed: with the original code the test **fails** at
  `expect(document.activeElement).toBe(input)` after the first switch;
  with the fix it passes.
- Suites green: `__tests__/components/pages/test/` (12 files / 135 tests),
  keymap + funbox + test-timer suites (5 files / 53 tests).
- Lint/typecheck: `oxlint --type-aware --type-check` on changed files clean
  (after fixing test-file index-access style).

## Audit of other readers of these resources

- `keymapLayoutObject()`:
  - `keymap-look.ts` — **fixed** (the only in-Suspense reactive read).
  - `loadKeymapLayout()` (`states/test.ts:304`) — called only from the
    keydown handler (`input/handlers/keydown.ts:73`) → no Listener → no
    Suspense interaction. Safe.
- `inputLayoutObject`: only read via `loadInputLayout()`
  (`test/layout-emulator.ts:35`) — event-driven. Safe.
- `EventLogViewerPage` uses `getKeymapLookFromConfig()` → benefits from the
  same fix.

## layoutfluid flow (context)

- `layoutfluid.applyConfig()` (`test/funbox/funbox-functions.ts`) sets
  `layout` + `keymapLayout` to `customLayoutfluid[0]` at test start (why
  `keymapLayout` is `"qwerty"`, not `overrideSync`, in a fluid test).
- `layoutfluid(tick)` (`test/timer-effects.ts`) runs on each timer tick:
  at each `time/layouts.length` boundary it `setConfig`s both `layout` and
  `keymapLayout` (nosave). `rememberSettings()` persists them at test end.
- Only the `keymapLayout` write caused the wipe; the `layout` write does not
  (its resource `inputLayoutObject` has no in-Suspense readers).

## Cleanup status

- `TestPage.tsx` debug probe — **removed**.
- `debug-a4f2.page-spec.tsx` — **deleted**.
- `layoutfluid.page-spec.tsx` — rewritten as the clean regression test.
- Final diff: `keymap-look.ts` (1-line fix + comment),
  `useResourceWithPromise.ts` (return type + comment), new test file.

## Open item (in progress)

The regression test types `letters[0]`, `[1]`, `[2]` of the first word. In
time mode the words are **random from `static/languages/english.json`**
(200 words, min length 1: "be of a to in he it I as on at by we do or if no
so up go") → a 1-2 letter first word would break the test (flake).

- `words: [...]` harness option forces `mode: "custom"` — incompatible with
  layoutfluid's `mode !== "time"` early-return.
- RNG seam exists: `src/ts/test/words-generator.ts:41`
  `const random = Math.random;`. Harness does not currently stub it
  (no `Math.random` spy in `__tests__/__harness__/`).
- Lint constraints hit while writing the test: base tsconfig
  `noUncheckedIndexedAccess: true`; oxlint `no-non-null-assertion`
  (so `letters()[0]!.char` is out — need an explicit undefined check or a
  deterministic word list).

Decision pending: (a) stub/seed the RNG in the harness for this spec,
(b) add a harness option to inject words without flipping the mode, or
(c) restructure the test to type whatever letters exist and assert
focus only (weaker, but data-independent).
