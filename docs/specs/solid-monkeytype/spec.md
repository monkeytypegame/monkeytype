Status: ready-for-agent

# Spec: the frontend's final, fully-Solid state

Reference target for every remaining migration step. Each small conversion PR should move the code toward this picture and away from nothing in it. Step order lives in `roadmap.md` next to this file. Decisions were settled in a grilling session on 2026-10-24 and are summarised under "Settled decisions" at the end.

## Problem Statement

The frontend is most of the way through its move from vanilla imperative DOM code to SolidJS. The shell, routing, every page apart from the test page, all modals, the commandline UI, header, footer and notifications are already Solid. What's left is concentrated and deeply coupled:

- The **typing test**: a handful of imperative "engines" that Solid components hand their elements to (words layout, caret, pace caret, break joining, focus mode, monkey power, funbox document effects, result word highlight, screenshot), all glued together by test-ui, a module that test-logic and the input handlers called directly (deleted in T5).
- **Two copies of state** that must stay in sync by hand: a mutable config object next to the config store (and an event bus that fires *before* the store updates, so listeners see stale store values), and a mutable user snapshot that callers mutate and then "set" next to a reactive snapshot mirror.
- **Global event buses** (config, auth, restart test, timer) standing in for state and direct calls.
- Bridges that exist only for legacy callers: `__nonReactive` collection reads, a DOM-wrapper utility library, a "mount the page only once it is attached" workaround, `onDOMReady`.
- **Theming relies on internal markup**: themes, funbox CSS and user custom CSS target ids, class names and a made-up `<letter>` element, so markup can't change without breaking them.

For a developer, this means two ways to do everything. It is unclear which one is canonical, many changes need edits in both worlds, ordering bugs come from the event-before-store hazard, and small conversions are hard to scope because it isn't clear what the end state should be or what blocks what. For a user, it means intermittent bugs at the seams (stale config in listeners, render/measure races, settings lost mid-restart, flashes during restart) and a slower path to features like tribe and replay.

## Solution

One architecture, described below as the final state:

- **One Solid root** renders the whole app. The static HTML holds only what must work without JS/CSS (the no-JS/no-CSS warnings) and the entry script.
- **State has one home per concern**: config in a single store, the user in a single user query, server data in TanStack Query/DB collections, engine state in the engine's own module, UI state in signals/stores under the states area. Changes propagate through reactivity and direct commands, not event buses.
- **The typing test splits into three layers with one-way dependencies**:
  1. a DOM-free **test engine** (lifecycle phases, words, timer, EventLog, stats, funbox plugins) that owns its state and exposes commands and read-only signals,
  2. an **input layer** (the WordsInput component plus handlers) that turns browser input into engine commands and render-store writes, never rendering synchronously,
  3. a **render layer** (TestPage, Words and the components around them) that owns every element it draws, including layout (line jump, tape scroll), drives both carets, and runs every fade.
- **Imperative DOM work survives only inside the component that owns the element** (measuring, animating, canvas, focus), started from that component's lifecycle. Document-level effects (body classes, head links) each belong to one dedicated component, like Theme and Font do today. Body classes go through the `useBodyClasses` hook (a `classList`-style record, removed on cleanup), never hand-rolled `document.body.classList` calls; each class has one owner.
- **Built the Solid way, not ported**: every step lands its code in idiomatic Solid form (state in signals, stores or queries; derived values as memos or plain functions; effects only for real side effects; components owning their elements and lifecycle), not vanilla logic moved into a component. A straight port or temporary bridge is allowed only as a stepping stone, when it splits the work into manageable steps or unblocks other conversions; its step says so and names the step that finishes it. Stepping-stone code carries a comment in the code saying it is temporary, what replaces it, and the roadmap step that does (eg. `// Stepping stone: replaced by <what> in T7`), when one matches.
- **Theming targets a stable attribute API**, `data-ui-element` / `data-ui-state` / `data-ui-variant`, which navigation already uses. Ids and classes become internal.

Users should see no behaviour change, except where a bug at today's seams disappears and except intended deviations listed per PR.

## User Stories

### Typists

1. As a typist, I want each keystroke to show up in the next frame, so that typing feels instant no matter how much of the app is reactive.
2. As a typist, I want the caret to move smoothly and land exactly on the next letter, so that I always know where I am.
3. As a typist, I want the pace caret to keep its pace across line jumps and tape scrolls, so that the comparison stays honest.
4. As a typist, I want line jumps to keep my active line at the same height, so that my eyes don't have to chase the text.
5. As a typist using tape mode, I want the tape to scroll smoothly and keep the active word at the margin, so that I can read ahead.
6. As a typist, I want typo hints under my mistakes, merged when they would overlap, so that I can see what I typed.
7. As a typist in an RTL language, I want words, caret and typo hints to follow the word's own direction, so that mixed-direction text renders correctly.
8. As a typist, I want joined-script words (e.g. Arabic) to break and wrap correctly while I type, so that letters stay connected.
9. As a typist, I want focus mode to hide the header, footer and cursor while I type and bring them back when I move the mouse, so that I can concentrate.
10. As a typist, I want the "out of focus" warning to appear the moment the input loses focus, so that I don't type into nothing.
11. As a typist, I want a setting that requires a restart to fade the current test out, apply while it's hidden, and fade the new test in, so that I never see a flash or a double restart.
12. As a typist, I want several setting changes made during one restart to produce a single restart with all of them, so that the test doesn't flicker repeatedly.
13. As a typist, I want toggling a tag mid-test to apply to the current test without restarting it, so that I can tag the run I'm in.
14. As a typist, I want changing font, font size or typed effect to re-lay out the words straight away, so that the caret never sits in the wrong place.
15. As a typist, I want resizing the window to re-lay out words and carets, so that nothing overlaps.
16. As a typist, I want quick restart (tab/enter, esc) to reset words, caret, timer and live stats in one go, so that I can start again with no flicker.
17. As a typist, I want live stats (wpm, accuracy, progress, timer bar) to update every frame, so that I can pace myself.
18. As a typist, I want the keymap to highlight the next key and flash pressed keys, so that I can learn a layout.
19. As a typist, I want IME composition to show inline, so that I can type CJK and other composed scripts.
20. As a typist, I want caps-lock and other warnings to appear without delay, so that I notice before making mistakes.
21. As a typist, I want blind mode to hide my errors by CSS without changing what I typed, so that the result stays accurate.
22. As a typist, I want funboxes (mirror, CRT, nausea, layoutfluid, memory, etc.) to keep working, including their document-wide styling, so that the fun modes stay fun.
23. As a typist, I want monkey power effects to sit at the caret, so that the effect follows my typing.
24. As a typist, I want finishing a test to fade the words out and show my result straight away, with a spinner only if showing it is slow, so that I never see a needless loader.
25. As a typist, I want my result to appear even while it's still saving, with saving, PB, XP or an error with retry shown as they arrive, so that a slow server doesn't hold up my review.
26. As a typist, I want the result screen to show my stats, chart, words history with burst highlighting, and replay, so that I can review the test.
27. As a typist, I want to hover the result chart and see the matching words highlighted, so that I can find slow spots.
28. As a typist, I want a result screenshot that hides UI noise, so that I can share a clean image.
29. As a typist, I want practice words, quote rating, quote reporting and test sharing to open from the result screen, so that I can act on the result.
30. As a typist, I want sounds on keypress and errors to play in time, so that the feedback matches my typing.
31. As a typist, I want text-to-speech of the active word, so that I can practise by ear.
32. As a typist, I want custom text, quote search and word filters to change the next test straight away, so that I can practise what I want.
33. As a typist on mobile, I want the test config to be reachable and the input to stay in view, so that I can type on a phone.

### Signed-in users

34. As a signed-in user, I want my settings to sync and every open view to reflect a change at once, so that I never see stale settings.
35. As a signed-in user, I want profile edits, name changes, streak offset and Discord linking to update everywhere straight away, so that the app agrees with itself.
36. As a signed-in user, I want my XP, level and streak to update after a test without a reload, so that I see progress.
37. As a signed-in user, I want my activity calendar on account and profile pages, so that I can see my consistency.
38. As a signed-in user, I want quote ratings stored and shown consistently, so that my ratings don't vanish.
39. As a signed-in user, I want the tags active at the moment I finish to be saved with the result, so that my stats are grouped correctly.
40. As a signed-in user, I want tags, presets and filters to apply without a reload, so that my workflow stays smooth.
41. As a signed-in user, I want signing out to clear user data everywhere, so that nobody else sees it.

### Theme and custom CSS authors

42. As a theme author, I want to target stable `data-ui-element` / `data-ui-state` / `data-ui-variant` attributes, so that markup refactors don't break my theme.
43. As a theme author, I want every themeable part of the test (words, word, letter, caret, pace caret, typo hint, live stats, result parts) to carry a `data-ui-element`, so that I can style all of it.
44. As a theme author, I want letter and word states (correct, incorrect, extra, typed…), the active word and the words modes (blind, highlight, flipped…) exposed as `data-ui-*` attributes, so that I don't depend on internal class names.
45. As a user with custom CSS, I want old selectors to keep working until a single announced removal, so that I have time to move my CSS over.
46. As a funbox CSS author, I want funbox styling to keep a stable hook (body-level funbox state and the funbox stylesheet), so that funbox styles apply.

### Multiplayer (tribe) (WIP) 

47. As a tribe player, I want to join rooms, chat, ready up and race with other players' carets on my words, so that I can race friends.
48. As a tribe player, I want tribe result bars and standings next to my result, so that I can compare.

### Developers and agents

49. As a developer, I want one canonical way to read and write config, so that I don't have to sync two copies.
50. As a developer, I want config reactions to be effects on the config store, so that I never read stale values in a listener.
51. As a developer, I want test restarts to be triggered by the config metadata's restart flag, so that callers don't have to remember to restart.
52. As a developer, I want the user to be one store with named mutations and one read function, so that there is a single copy, updates are tracked and nothing is mutated in place.
53. As a developer, I want server data to come only from queries and collections, and small collections to have one getter that is reactive in components and synchronous elsewhere, so that caching and reads are uniform.
54. As a developer, I want the test engine to have no DOM access and own its state, so that I can test it headless and feed it to replay.
55. As a developer, I want the EventLog to stay the source of truth for stats, with pure stat functions of an EventLog, so that replay can recompute every stat.
56. As a developer, I want `finish()` to be a cheap synchronous transition, so that nothing can race a half-finished finish.
57. As a developer, I want input handlers to write only to the engine and the render buffer, so that input never triggers synchronous rendering.
58. As a developer, I want each element on screen to belong to exactly one component, so that I know where to change it.
59. As a developer, I want Words to be the only thing that drives layout and the carets, so that all measuring happens in one place after one flush.
60. As a developer, I want document-level effects (body classes, head links, global listeners) in dedicated components, so that they're mounted, cleaned up and visible in the tree.
61. As a developer, I want no global event buses, so that data flow is traceable through imports and signals.
62. As a developer, I want the DOM-wrapper utility library and `onDOMReady` gone, so that new code can't reach for them.
63. As a developer, I want lint rules that enforce each layer's boundary as soon as it's clean, so that the codebase doesn't regress.
64. As a developer, I want commandline entries generated from one config metadata source, so that adding a setting needs one edit.
65. As a developer, I want pages to mount like any Solid component, so that the "wait until attached" workaround can go.
66. As a developer, I want all component styling in Tailwind, so that there's one styling system.
67. As a developer, I want each migration step to be small and independently mergeable, with intended behaviour changes listed and recorded, so that review stays easy and nobody re-flags them.
68. As an agent, I want a spec and roadmap naming the target shape and order, so that I can pick up one step without re-deriving the plan.
69. As a developer, I want the test page to be testable through one harness (render, type, flush frames, assert), so that refactors are safe.
70. As a developer, I want dead legacy modules deleted, so that search results only show live code.

## Implementation Decisions

### App shell

- One Solid render root. Boot work that today waits on DOM-ready (body transition, app-ready flag, server-configuration sync, merch banner, service worker) moves into the App component's lifecycle or a DOM-free boot module. `onDOMReady` and the ready module are deleted.
- The static HTML keeps only: the theme fallback variables and CSS layer order, the no-JS/no-CSS warnings (they must render without JS/CSS), the funbox stylesheet link hook, the captcha script and the entry. Showing or hiding the warnings is done by state or CSS (the stylesheet hides the no-CSS box, so screenshots skip it), not by DOM queries scattered across modules.
- Pages mount in the document: the page switcher builds the next page only once the old one has faded out (`AnimeSwap`), so page content can measure, focus and query on mount like any component. The page wrapper no longer delays content mount, and sets the visible page on mount.
- Routing stays on the TanStack Solid Router (route tree, guards, loaders, loading steps, blocking vs background data as in the glossary). Vanilla modules that need to navigate use the router instance handle; that bridge may remain.

### State

- **Config**: the config store is the only copy. The setter validates, writes the store, persists, then anything else. The mutable config object, its event bus and the full-config-change start/finish events are deleted. Reactions are effects on the specific keys they care about. Non-tracking reads in plain functions (engine, commandline actions) read the store directly. Batch-applying a whole config (preset, import, sign-in) is one batched store reconcile, so effects run once.
  - Interim rule until the event bus is gone: the store must be updated *before* the event fires, so listeners never see stale values.
- **Config metadata** is the single source for settings UI, commandline generation, validation and restart behaviour (`changeRequiresRestart`). The separate commandline-metadata module is merged into it. Commandline icons use the icon component's types, not strings.
- **User**: one TanStack Query, the user query in `queries/user.ts` (key `["user", "user"]`), replaces both the mutable user snapshot and its reactive mirror. The module holds everything about the user (load, reads, writes, actions); the query itself is private to it.
  - Not a TanStack DB collection: there is no sync source to back it (a query collection's refetch resolves before the row lands, and a disabled query doesn't clear it on sign-out), so a local-only collection only added a second copy that a store had to mirror, and TanStack optimistic transactions hide direct writes made while they are pending.
  - It is a **session query**, made with `createSessionQuery` (`queries/utils/session-query.ts`): server data held for the signed-in session. Its key is always user-scoped (`["user", name]`), so the sign-out reset of every `["user", ...]` query clears it. It never goes stale, is never collected and never refetches on its own; `networkMode: "always"`, so offline a download fails at once instead of pausing.
  - Loading: `loadUserData()` downloads the user (the query function maps the API shape) and is the only fetch; sign-in and its retry always download. Sign-out clears it through that reset, not a call from auth.
  - The cached user holds what the snapshot held. Test activity is plain data (days and last day), seeded into `states/test-activity.ts` (one `{date, tests}` per UTC day, past years merged in on demand), which owns its updates after a test. Tags get their own session query beside the user, reading the same endpoint (see Server data); the last-result signal stays a signal.
  - Signed out means no user; consumers handle "no user". No default user stands in. A failed user fetch shows the error and leaves no user (today it silently falls back to defaults). Sign-in waits for the user inside the blocking user-data step, as it does for tags, presets and custom themes.
  - **Reads**: `getUserData()` returns the cached user, typed readonly: reactive inside components and effects, a plain synchronous read elsewhere (engine at finish, plain modules), never suspends. It tracks a trigger fired when the cached user is replaced (at once after this module's writes, and from a query-cache listener for fetches and resets), then reads the cache; there is no store copy. Readers re-run on any change, so an effect that needs one field keys on that field (or a memo over it), not on the whole user. `useUser()` is the read-only query (it never fetches) for components that need its status (pending, error), eg. with `AsyncContent`; reading its `data` during a download suspends.
  - **Writes**: named functions only; the cache is never written in place. Each write applies a recipe to a copy and keeps the identity of parts that didn't change (structural sharing), so memos and `For` over those parts don't re-run. Mirrors of what the server already did (xp, streak, typing stats, PBs and PB reset, leaderboard memory, badges, inbox count, Discord link) are direct writes with no API call or refetch. User-initiated changes (name, Discord unlink, streak offset, quote ratings, favourite quotes, profile) are TanStack mutations built with `optimisticMutation` (`queries/utils/optimistic-mutation.ts`): applied at once, the API called, the server's values kept on success; on failure only the fields nobody changed since roll back, so direct writes made meanwhile survive. `runMutation` runs them outside components and returns failure as an error, never throws; offline they fail and roll back at once. Server-owned flags (banned, verified, leaderboard opt-out) have no setters.
  - The auth bus's snapshot-updated event goes away; consumers read `getUserData()`.
- **Auth**: auth state is a signal (unknown, signed in, signed out) in `auth/state.ts`, beside the signed in user (`getAuthUser`, the provider's `AuthUser` with its linked auth methods; the user id and verified flag are memos over it, so linking a method doesn't re-run what depends on the id), which the router's auth context and UI read. The user-data load sits next to it as state (loading, loaded, failed with an error) plus a `reloadUserData()` command; the router's auth context reads it for the blocking user-data step (user, tags, presets, custom themes) and its retry, instead of receiving a promise through an event. The auth bus (both its auth-state-changed and snapshot-updated events) is deleted. Auth sits behind a provider interface (`auth/providers/types.ts`: `AuthProvider`, an own `AuthUser` and `AuthError`), so self-hosting can run without Firebase; the provider declares the auth methods it offers (`methods`: `"password"` when offered and third parties, each with its display name and icon, most preferred first), and the app hardcodes none: an auth method is `"password"` or a third party's id, and the UI renders sign-in buttons and account settings from the provider's list; implementations live in `auth/providers/`, and the Firebase one (`auth/providers/firebase.ts`) is the only importer of the Firebase auth SDK; and the backend's token checks and user admin sit behind a matching interface with `firebase-admin` as one implementation. Auth emails (verification, password reset) are sent by our server with links from the backend interface, never by the frontend provider. Firebase analytics is its own module, not part of the auth provider. Three modules: the auth system module (`auth/system.ts`) is the only module that talks to the provider and the only writer of the auth signals (auth state, signed in user), from its provider's user changes and its own add/remove method, with the in-use queries over the user's methods in `auth/state.ts`; it publishes the provider's auth methods (`getProviderAuthMethods`) and holds the provider-neutral auth logic (init failure leaves auth unavailable, a sign up holds back user changes until the backend user exists; a new third party user is the pending sign-up user in `auth/state.ts`, and the sign-up modal opens while it's set) and no UI; auth actions (`auth/actions.ts`) holds the user-facing auth flows only (every action shows its own notifications and returns just a status, so callers never notify for it; loader, API calls: sign in/up/out including the third party sign-up's name step, add/remove auth methods, reauth, verification email), and boot starts auth through it (`startAuth`); `auth/system.ts` is imported only by auth actions and the API adapter (`getIdToken`: actions import the API, so the adapter importing actions would be a cycle), and the provider (`auth/providers/*`, its types aside) only by `auth/system.ts` and boot, which picks it (lint-enforced: `no-restricted-imports` in `frontend/.oxlintrc.json`); everything else reads `auth/state.ts`, which holds, beside the auth signals, auth availability, the provider's auth methods and the pending sign-up user (outside auth, "signed in" means `auth/state.ts`'s user id, never the provider's user); the auth system module's operations are single provider steps named as such (`createProviderUser`, `linkMethod`); a session-data module owns the user-data load (user, tags, presets, custom themes, remote config, Sentry user), its state and `reloadUserData()`, started by an effect on the signed in user id. The load state is derived from the user id: idle while signed out, loading while signed in until that user's load ends, so nothing reacting to sign-in sees idle; a load overtaken by sign-out or a newer load doesn't write.
- **Server data**: Query for read-only server data, session queries for the session's own small data (the user with its tags, presets, custom themes), DB collections for the remaining user-owned lists (results, connections, ape keys, inbox, filter presets).
  - Tags, presets and custom themes are session queries like the user. A session query holds either one record (the user) or a list (tags, presets, custom themes); a list query names its items' id, and that shape picks how its optimistic mutations roll back: by field for a record, by id for a list (only the items a mutation changed, unless changed again since). Tags are their own list query beside the user, so tag edits don't replace the user object. Each query reads the user endpoint as if it were its own: the user query, the tags query and the filter presets collection each call `fetchUserFromApi` (`ape/user.ts`) and pick their part; it shares one request between them and caches the response until sign-out, so only it knows the endpoint is shared; `active` stays a local signal backed by localStorage. Presets and custom themes are each one `createSessionQuery`. Each exports plain getters (`getTags()`, `getActiveTags()`…), reactive in components and synchronous elsewhere, the same read shape as `getUserData()`, documented as "returns only what's loaded, never fetches". They replace both `__nonReactive` and the live-query hooks.
  - `__nonReactive` exists only for old-style code. It is not replaced one-for-one: each caller is rewritten as Solid code (or moved into the engine) as part of its own step, and `__nonReactive` is deleted once the last caller is gone. Reading a getter outside a tracking scope, as the engine does at finish, is ordinary Solid usage, not an escape hatch. Sign-in already waits for tags, presets and custom themes inside the blocking user-data step, so they're loaded before any test can start; no extra blocking data is added.
  - Large reads (all results) use the async `*Once` form and stay off hot paths.
- **UI state**: module-level signals and stores grouped by feature in the states area, created with the existing helpers. No plain `let` state that UI reads. Engine state is not here (see below).

### Typing test: engine

- **DOM-free and self-owned**: the engine owns its state in its own module (phase, active word index, words, timer, live stats, current result, save status) and exports read-only signals plus commands. Only the engine changes engine state. The general test state module keeps only UI state (focus, hidden flags, input position), and its `__nonReactive` escape hatch goes away.
- **Phases**: idle → active → finished, plus restarting. How the test ended is one value beside the phase, `getTestEnd()`: completed, bailed out, or failed with its reason (null until it ends), so readers match one phase and the reason sits with the state. Commands: start, restart, finish, fail, retry save, plus word navigation. The restart-test and timer buses are replaced by these commands and by the timer living inside the engine.
- **Layout** (since T6a): `test/engine/`. `state.ts` holds the signals and the small commands (word navigation, bail out, word facts, live stats); `commands.ts` the lifecycle (start, finish, reset, restart), apart so the timer and the EventLog can import the state without a cycle; beside them the words (`test-words.ts`, read-only `words` plus `pushWord`/`resetWords`), the test settings (`test-settings.ts`, since T6b), the result build and its validity checks (`result.ts`, since T6c), the timer and `events/`. Until T8, test-logic stays outside as the glue that calls these commands and does the UI work around them (notifications, fades, word generation, saving); T6b and T6c shrank it, T8 dissolves it (below). The timer's UI side effects (time warning sound, layoutfluid, low fps mode) are effects on its tick, running and slow-timer signals in `test/timer-effects.ts`; the effects run synchronously on each tick write, catch-up ticks included.
- **test-logic dissolves** (T8a–T8d); `test-logic.ts` is deleted, nothing replaces it as glue:
  - **Into the engine**: the restart request and its request-time steps, the `changeRequiresRestart` flag effect, generation (`prepareRestart`, `init`, `addWord`), test start, the rest of the result work (incomplete tests, long custom text progress, today's seconds, tag PBs) and the full save (API request, local result, xp, crown, daily rank; the save status and retry stay engine state). The engine shows its own notifications through `states/notifications`. The words generator, custom text, practise words, funbox (the whole folder: `init` will call `Funbox.activate`) and tts (funbox functions use it) and pace-caret timing moved under `test/engine/` (T8a) and follow the engine's rules; the engine lint's "modules around it" group lists only test-logic, the page bridge and timer effects.
  - **Out of the engine, as effects on its signals, owned by the feature that cares**: result UI (confetti, replay, result display state, crown shown) in TestResult/TestPage; test-start analytics in the analytics integration; timer UI side effects in `test/timer-effects.ts` (final). Such modules react to the engine and never orchestrate it.
  - **Elsewhere**: the router calls `Engine.stop()` when a navigation leaves the test page and WordsInput blurs itself on `isLeavingPage()`; restart/repeat handlers live in their button components; whether the test page is mounted is UI state in `states/test`, owned by TestPage, which the engine reads; test-logic's config subscriber splits: arabic lazy mode is a config-area effect (on any page), the keymap "next" highlight belongs to Keymap, the zipf check to the zipf funbox definition.
- **Result screen while restarting**: a restart from the result switches the phase to restarting at once, while the result is still fading out. Result-screen readers read `isTestFinished()` and stop there; the fade-out is display only (TestPage's own state).
- **Restarts driven by the config flag**:
  - The config store updates immediately, so the UI showing the setting reflects it at once.
  - The engine reacts to changes on keys flagged `changeRequiresRestart` by requesting **one** restart. Several changes during the same restart merge into it; callers no longer trigger restarts themselves.
  - Everything that runs or renders the test reads the **test settings** (the settings the test was generated with, held by the engine), not live config. The restart looks like fade out → generate → fade in, but the engine knows nothing about the fades: generation and display are separate (below). A change while the old test fades out supersedes the generation in progress: no second fade, no double restart.
  - Off the test page, there's no fade: the next visit generates with the current config.
  - **How it runs** (since T6b): a request switches the phase to `restarting` and **starts generating at once** (test-logic's `prepareRestart`, which retakes the test settings right before generating the words, after init's own config fixes). Each request gets a generation token (`Engine.requestRestart`); a newer one **supersedes** the generation in progress, which drops out at its next step without committing anything (`Engine.isCurrentRestart`). The current one commits in one batch: a new `getTestId()`, phase `idle`, live stats cleared (`Engine.commitRestart`; WordsInput clears its value on the new test id), also after a failed init (TestInitFailed shows). No stages, no callbacks from the UI.
  - **Which requests supersede**: only a settings change (the flag effect's request), so the new test uses it. Any other request (tab, restart button) while a restart is in progress or still animating (`isRestartAnimating`) is dropped, as on master: the test it asks for is the one coming. Options are the first request's. Request-time steps (no_quit refusal, the long-test quick restart block, recording the incomplete test, repeat/quote-repeat detection, the practise-words revert) run when a restart starts, while the old test is current.
  - **Display** is TestPage's: on `restarting` it fades out what's on screen (the words or the result) and marks the restart animating; once that fade-out has ended **and** the engine committed a new test id, it swaps the new test in while hidden (UI flags, `replaceWords` outside effects and batches, focus, then the restart's side effects: sounds, ads, result highlight, random theme), fades it in, then clears `isRestartAnimating`. The swap focuses the words input while the test is hidden, so the caret's blink restarts unseen. A restart requested while the new test fades in (a settings change) fades it out again.
  - **Custom text** (since T8a2): a store in `test/engine/custom-text.ts`: the current settings (persisted), the saved text it is (`getSavedCustomText()`, `{ name, isLong }`) and the saved texts (with long text progress), all reactive. One batched `setCustomTextSettings(update)` writes it: a new text or mode without a limit value limits to the text's length, and a text written without a saved text clears it (CustomTextModal carries the saved text it loaded or saved until apply). Every settings write fires a trigger (`trackCustomTextChange`); an effect beside the flag effect restarts on it in custom mode, like a flagged key narrowed to custom mode, without serialising the text. The long text progress written on the result screen passes `{ restart: false }`. Callers no longer restart after writing it (custom text modal, saved texts, practise words, `__mt.setCustomText`); URL test settings and challenges keep their trailing restart, as the settings UI does, since it also covers config already at the asked value. Practise words starts with `resetBefore()`, so the restart its writes request doesn't revert it; the revert restores the whole custom text (mode included) and its saved text.
  - **The flag effect** lives in test-logic for now (one effect per test settings key; it moves into the engine with the request-time steps in T8b). `changeRequiresRestart` may be a function of the config that narrows it (customLayoutfluid: only with layoutfluid active); the key is a test setting either way. The settings UI (TestConfig, the mobile test config modal, the custom amount/duration modals, commandline config commands) still requests a restart after its write, since picking the current value restarts too; when the write changed a setting, the effect's request came first and this one is dropped.
  - **Test settings** (`getTestSettings()`): the flagged config keys plus the custom text, the saved text it is (`savedCustomText`: long text progress, quick restart, the long text notice) and the selected quote id. Read by the words generator, the timer, the EventLog context, the result build, pace caret, live stats, words layout and caret; settings UI reads live config.
  - Tags are not test settings: they're live. Toggling a tag mid-test applies to the current test and keeps it running.
- **Finish**:
  - `finish()` / `fail()` are cheap synchronous transitions: stop the timer, set the phase, freeze the EventLog. The result signal starts empty ("calculating").
  - The engine then computes the result after giving the browser one paint (so the fade can start), and publishes it. It reads the **current** active tags through the collection's synchronous getter at that point.
  - Saving is a separate async process the engine starts but doesn't await, exposed as a save-status signal (saving, saved with PB/XP response, failed) with retry as a command.
  - PB comparison and the today tracker run after finish (result screen or async), not inside engine finish.
  - **How it runs** (since T6c): `Engine.finish(end)` stops the timer, force-releases keys, freezes the log, then sets the end, phase `finished` and the result to null in one batch (`isResultPending()` until it's built). After a paint (`after-paint.ts`: a task from the next frame's callback) it builds the result (`buildResultData`: the result object, whether a field is undefined/NaN, the first failed check, AFK) and publishes it, the frozen log included (`eventLog`). The result stays until the next finish; restarts and navigation are dropped while it's pending. test-logic's `finish` is a thin wrapper; one effect on `getResultData()` does the rest that isn't display: notifications, incomplete tests, long custom text progress, today's seconds, the crown and tag pbs, and starting the save. Save: `Engine.save(run)` runs test-logic's request without awaiting it, drives `getSaveStatus()` (idle, saving, saved, failed with whether it can be retried) and keeps `run` for `Engine.retrySave()`; a restart clears both. test-logic still handles the response (xp, local result, crown, daily rank).
  - The today tracker counts today's saved results through an async query (`getSecondsTypedSinceOnce`) and exposes the time as a signal the result screen reads.
  - Profile a worst-case (very long) test before considering anything heavier, like a worker.
- **Stats** stay pure functions of an EventLog. Live hot paths may add running tallies next to them, never replace them (the replay constraint). Each tally has a parity test: for a typed event sequence, tally equals the pure function on the built log.
- **EventLog**: engine state like the rest.
  - The engine owns the event arrays and pressed keys; `logTestEvent` is an engine command input calls. Translating browser events into event codes (key code mapping, which keys are tracked) is input-layer code.
  - The raw arrays stay plain, not reactive (a write per keypress). The engine exposes derived signals: current input, live stats, and the frozen log (the result data's `eventLog`: its input), which replaces the test state module's last-event-log signal.
  - Live acc and burst are memos on a trigger the engine fires in a shared rAF flush after `logTestEvent` (and after measuring a word's burst), so logging never renders synchronously. Current input stays a plain synchronous function: input reads it mid-keystroke, and no renderer reads it. Timer stats (wpm, raw, seconds) are set by the timer each tick. The frozen log is published in the same batch as the result, so readers never pair a new log with an old result.
  - The log is the engine's truth for typed input. The render layer never reads it; it gets typed input from the render store, which input writes alongside the log.
  - Context: setting-derived fields (mode, mode2, custom text limit, nospace funbox) come from the test settings, never live config; target words and Korean status from the engine's words (Korean status stays one test-level boolean derived from the words, unless stats turn out to need it per word); bailed out is read at freeze.
  - Lifetime: on finish/fail, pressed keys are force-released (estimated keyups), then the log freezes and later events are dropped. A restart resets the live log at once; the frozen log stays until the next finish.
  - Bump the EventLog version only when its shape changes, not when a field's source moves.
- **Word facts** fixed for a test are computed once at generation; this redoes the idea of open PR #7787 on top of the render store. Direction is carried on the word and the render store. Has numbers/newlines/tabs and Korean status are test-level: nothing reads them per word, and they scan the wordset because the answers must hold before the later words stream in.
- **Pace-caret timing** (where the pace caret should be at time t, as a word/letter target) lives in the engine, DOM-free.
- **Funboxes are engine plugins**: pure hooks for word generation and transforms, timing and input rules, with no DOM access. Hooks get the input they need (current input, input for a word) as arguments; they never import the EventLog. Document-wide effects belong to the Funbox component; display tweaks are `data-ui-*` state or the funbox's CSS.

### Typing test: input layer

- The WordsInput component owns the hidden input element, its listeners, its position and autofocus. Handlers call engine commands and write the words render buffer.
- **Input follows what's on screen**: a new test is `idle` as soon as it's generated, while it may still be fading in. Input is accepted only once it has entered: the handlers refuse input while `isRestartAnimating()`. The words input is focused at the swap, while hidden, not after the fade-in: focusing restarts the caret's blink, which would flash on a visible test.
- Input never renders or measures synchronously, with **one documented exception**: the overflow check deciding whether a typed word would leave the line, a synchronous measurement exported by Words. Keep it unless a clearly better approach turns up.
- Global hotkeys stay a declarative hotkey registry.

### Typing test: render layer

- **Words is reusable** (since RW1): it renders one render source (`WordsRender`, made by `createWordsRender()` in `states/words-render`): the words plus the progress of the player it follows (input, active word), with its own frame buffer and flushed hooks. That render source is the only input to Words, Word, WordLetter and TypoHints, including the typed input that layout and the caret position from. The followed player is the main player: its caret is the main caret (caret style, blink, tape lock) and its rendered active word alone drives line jumps and tape scroll. The local test's render source is `localWordsRender`, fed by the input path through the module's bound writers (`setWordInput`, `replaceWords`, …). Words reads display settings from the viewer's own config; test facts come as props (`timed`, `finished`, `focused`, `blurred`, `focusMode`, `resizeWrapperOnLineJump`, `overflowGuarded`), and Words writes no global test state: it reports through callback props (`onActiveWordLayout`, `onMainCaretMove`, `onLineHeight`, `onBeforeWrapperSize`). Which words and lines a mount shows (line jump, tape scroll) is that mount's own layout state, so several mounts of one render source can differ. Words renders its own wrapper (`wordsWrapper`): the viewport that clips the words (tape mode masks its sides) and that the layout sizes to three lines; a mount's overlays (the test page's words input and out of focus warning) go in as children, and `hidden` hides it (memory funbox). `TestPageWords` is the test page's mount (`isTestPage`, `paceCaret`, click to focus): it alone carries the `#wordsWrapper`, `#words`, `#caret` and `#paceCaret` ids (custom CSS; our styles key on `data-ui-element`, at the ids' specificity), feeds the overflow check and the input path's "is the previous word still shown" check (`isWordRendered`, registered into `states/words-render` so the input layer imports no UI), and turns the callbacks into the words input's position, the window scroll and `mainCaretPosition`. Other mounts (eg. tribe spectating) pass their own render source and only the props they need. Other players' carets on a mount aren't built yet (TR1).
- **Words owns all layout**: after each flush it runs one layout pass: line jump, tape scroll, input positioning and caret updates. Joining-script dots (dots typed effect) are CSS only: letters stay inline, so nothing is measured and nothing writes into Word. The word-element registry is private to Words: Words creates one per instance, its Word and line breaks register through a callback prop, and it also holds each word's letter elements: Word registers a handle (`el`, `getLetter(i)`, `getLetterCount()`) over the letters its WordLetter callback refs fill (TypoHints gets `getLetter(i)` from Word as a prop). The layout builds the carets with the registry, so they look words up by index. Caret debug marking is reactive on WordLetter: its classes follow a target signal the pace caret sets. Only the overflow check is exported, reading the test page's Words' registry.
- **The test page keeps the active line in view** after each layout pass: Words reports the active word's final position (`onActiveWordLayout`), and during a test, when the words wrapper is taller than the window, `TestPageWords` scrolls the window to it (down only while typing, both ways when recentering after a resize or on request). The focus flow asks for a recenter through a request signal. Before the test, TestPage keeps the test block in view.
- **Carets: Words renders and drives both.** Words is the only thing that drives the caret and pace caret; nothing outside Words calls them; the line-jump/tape-scroll handoff is internal to Words. Decided in T3, a mix: Words renders the caret elements with their style class, visibility (caret: words input focused, test not ending or finished, window not resizing; pace caret: has a target) and blinking (off in focus mode) reactively; movement (position, line-jump and tape-scroll margins) stays anime.js animations on a private imperative handle the words layout owns, so it looks as before. The pace caret's timing is a DOM-free module whose output is a target signal (word, letter, step end). Tribe carets follow the pace caret: Words renders one per other player, from positions its mount is given (not the room store directly), each heading for a target (`stepEnd` = now + the room's update rate), and the layout's caret list (`allCarets`) carries their line-jump and tape-scroll handoff; nothing outside Words moves them.
- **TestPage runs all fades**, driven by the engine's phase: words fade out on finish; when the fade-out completes, a spinner is inserted and painted (CSS, it fades in only after 0.5s), then the result is rendered and fades in. Rendering the result (and building it, if it isn't built yet) runs on the main thread; the spinner's CSS animations run on the compositor, so it shows and spins only when that's slow. Restart fades are TestPage's own (since T6b, see the restart flow): the engine never waits for them. Since T6c the finish fades follow the phase: when the words have faded out TestPage does the result's display work (hide the test, result words, replay, focus mode, funbox clear, ad, free the words DOM) and fades the result in, a painted frame after the delayed spinner (which also waits for a result not built yet); a restart once the result is built but before it shows goes straight to the new test. TestPage reaches the result through a ref for its fades; WordsInput lets go of the focus when the result shows.
- **test-ui is deleted.** Sound and keymap highlight are direct calls from the input layer, live stats are engine signals (since T6a); monkey power listens to `textInsertedEvent` in states; the restart's UI side effects (sounds, ads, result highlight, random theme) run in TestPage's swap (since T6b); monkey power stops its shake itself when a restart begins (since L3).
- **Focus mode**: a signal. The root layout binds focus state on the app, header, footer and banners; cursor hiding is CSS keyed off that state. One component owns the mouse-move exit listener.
- **Funbox component** owns funbox document state (body funbox state, the funbox stylesheet link, CRT scanline), derived from active funboxes.
- **Monkey power**: a component owning its canvas, positioned from the caret. TestPage renders it (the canvas portals to the body); its sparks start at `mainCaretPosition`, a signal the main caret's handle sets on each move (where the caret is heading, in page coordinates), and it stops its shake when the engine phase turns `restarting`.
- **Result**: fully component-driven. Word highlight on chart hover is part of the words-history component, driven by a highlighted-range signal the chart writes (`getHighlightedWordRange` in `states/result`); it measures the words it is handed on the first highlight after mount, a resize or new words.
- **Screenshot**: a screenshot-mode signal. Elements that hide during capture do it through state; the capture reads the result element through its ref.
- Visibility rules (blind mode, hidden letters, out-of-focus blur) are CSS on `data-ui-*` state, not JS.

### Theming and styling

- **Theme-facing API**: `data-ui-element` (identity), `data-ui-state` (one value from the component's status type, eg. a letter's `LetterStatus`, a word's `WordStatus`) and `data-ui-variant` (one value, eg. a letter's `tab`/`newline`). Facts independent of the state get their own attribute, one per fact, never a space-separated list: `data-ui-active` on the active word; `data-ui-word-highlight` (the highlight mode, eg. `next-two-words`), `data-ui-blind`, `data-ui-flipped`, `data-ui-colorful`, `data-ui-joining-script` and `data-ui-rtl` on words; `data-ui-corrected` and `data-ui-extra-corrected` on result letters; the caret and pace caret carry their caret style as `data-ui-variant`. The result words containers are `wordsHistory` and `replayWords`; their words and letters share the `word`/`letter` names, and words share `WordStatus` (typed means committed, in the replay too). Navigation already uses `data-ui-element`/`data-ui-variant`, and some themes already target it. Every themeable component gets them, including the test page: words wrapper, words, word, letter, caret, pace caret, typo hint, live stats, result parts. Ids and classes are internal and can change freely.
- **`<letter>` goes away**: letters render as `<span data-ui-element="letter" data-ui-state="…">` (inline by default, so no extra CSS). Any other made-up elements (`<hint>`) get the same treatment. The attributes come first (T1), on the old tags with their classes, so legacy selectors keep working; the tags become spans in CL3, the single announced break. Code finds letters through refs (each Word's letter list, from T4b), never by tag or selector.
- **Migration of themes**: each conversion PR adds the attributes and moves the bundled themes and funbox CSS over. Old ids/classes/`letter` selectors keep working until one announced removal step at the end, which is the single break for user custom CSS.
- **Styling**: all component styling is Tailwind through the class-merge helper. SCSS remains only for keyframes and base styles that must target `data-ui-*` (eg. letter colours from theme variables, blind mode); the test, caret and letter SCSS is rewritten against `data-ui-*` and the SCSS files are deleted by the end.

### Leaf UI and utilities

- No app code finds elements by selector: no `querySelector*`, `getElementsBy*` or `qs`/`qsa`, document-wide or scoped to an element. Components and their private helpers reach elements through refs (callback ref pattern, act in `onMount`), per the coding standards, and may measure and write on them imperatively (layout, animations, the overflow probe's temporary letters). Walking up from an element the code was handed (`event.target.closest(...)`) is allowed. `dev/` and tests are exempt: they verify the DOM.
- The DOM-wrapper utility library (`qs`/`qsa`/element-with-utils), the ref-with-utils hook and `onDOMReady` are deleted at the end.
- Server-provided HTML (notifications, simple modal, version history, quote-search highlight) keeps using `innerHTML`, sanitized, as the lint rule's allowlist.
- The activity calendar is a Solid component over plain activity data. The sorted table utility is replaced by the DataTable component. Third-party SDK wrappers (ads, analytics, Sentry) live in `integrations/`, keep their script handling but find elements through component refs or state. The Firebase app is shared there too (`integrations/firebase-app.ts`, the only place it is initialised): the Firebase auth provider and analytics each get it, so analytics doesn't depend on auth.
- Dead modules are deleted (result batches, character counter, discord avatar util, input indicator, the unused parts of input validation, tag builder).

### Dependency rules and enforcement

- Engine imports no UI, no input module and no DOM. It **may** import the data layer (collections, states, config).
- Input imports the engine and the render buffer, never components.
- Components import states, the engine's signals/commands and hooks. A component never calls back into input.
- Only components (and their private helper modules) touch the DOM.
- Each rule becomes a lint rule (import restrictions per folder, plus a ban on element queries, scoped ones included, and `innerHTML` outside the allowlist) **in the PR that makes that layer clean**: the engine rule with the engine split, the input rule with test-ui's deletion, the DOM-query ban at the end.

### Tribe

- Tribe lands only after everything else is Solid. It's re-ported from the `newtribemerge` branch onto the final architecture, keeping the decisions already taken: tribe state in the states area (room store, client signals), a single tribe route with sub-views derived from client state plus an auto-join route, tribe carets built like the normal caret, result parts outside the per-result-remounting result component.
- **Spectating** (built on RW1's reusable Words, not yet): a spectator mounts Words with a render source built from the room's seeded words, fed the followed player's position. Two views: one player ("their screen": your layout and config following their caret, so line breaks can fall elsewhere than on their screen) or all players in third person (Words follows the leader). The server relays positions only (`wordIndex`, `letterIndex` = input length, every 125–500ms), no typed letters: letters show untyped until a message carries input. Open for TR1:
  - Third person: who leads (proposed: the highest unfinished player), and what happens to carets whose line scrolls out (proposed: hidden).
  - Once input is sent: a non-local player's extra letters render only as far as they fit the line, the caret parked at the word's end (the overflow guard only protects the typist's own screen).
  - **Mid-race spectators can't rebuild the words.** The server doesn't send words: it emits the seed once, at race start (`room_init_race`), and every client generates the same words from it. It doesn't keep the seed, so someone joining mid-race never gets it and has nothing to render. Matching words also relies on nothing else drawing from the seeded RNG in between. Before spectating ships, the server stores the seed and sends it to late joiners, or sends the words themselves.

### Behaviour changes in conversion PRs

- A conversion PR may include intended behaviour changes if they're listed in its description and recorded under "Intended deviations" below, so reviewers and agents don't flag them as regressions. Bug fixes found along the way may ride along on the same terms.

## Testing Decisions

Good tests check behaviour through the highest available seam: render, act like a user, assert what's on screen or in public state. They don't check internal call order, mocks of sibling modules or private helpers. Layout and measurement can't be checked in jsdom; those claims are verified in the browser with the `__mt` debug handle (`checkLayout`, `runCommand`, `setConfig`) per the agent browser doc.

Seams, highest first:

1. **App-shell harness** (existing): renders the real route tree with fake auth, a test query client and controllable data. Used for routing, guards, loading steps and page lifecycle. Prior art: the app-shell routing spec and the loading-page timing spec.
2. **Test-page harness** (`frontend/__tests__/__harness__/test-page.tsx`, usage in its header; the main seam for the test): mounts the *real* TestPage with the real engine, types through WordsInput (input/beforeinput/keydown/composition), advances frames, and checks rendered words/letters (via `data-ui-*`), engine phase, live stats, the finish → result/spinner flow and the restart flow. Built early on the critical path, before the risky steps; every later test-page step keeps it green. Prior art: the render-words harness and the Words, WordsInput and TypoHints specs.
3. **Engine, headless**: commands in, signals out: restart merging and test settings, finish/fail transitions, calculating → result, save status, tags read at finish. No DOM.
4. **Pure modules** (existing pattern): letters/display rules, typo-hint merging, keymap converter, stats as functions of an EventLog, word generation, config setter validation, config metadata. Prior art: the letters/typo-hints specs, the config and config-metadata specs, the stats specs.
5. **Store/state modules**: the user's writes, actions and `getUserData()`, the session-query and optimistic-mutation helpers, config store apply/reconcile, words-render buffer flush. Assert through their public getters.

Also test as they change: funbox document effects (state and links on mount/unmount), the activity calendar component. Profile: letter rendering with attribute states, and finish on a worst-case long test.

## Out of Scope

- Backend, contracts and API changes (collections keep the current API shapes).
- Visual redesigns, and behaviour changes beyond seam-bug fixes and listed deviations.
- The replay system itself; only the constraint that the EventLog stays the source of truth and the engine runs headless.
- Replacing animejs, TanStack, Tailwind or the router.
- New tribe features beyond porting the existing branch.
- Converting server-rendered HTML (notifications, version history) into components.
- Static content pages outside the app (privacy, terms, security, email handler, 404 html).
- An issue-tracker setup: this spec and roadmap are the reference.

## Intended deviations

Recorded per track as conversion PRs land. Already accepted from the Words rewrite:

- Typed arrows (extra / replaced typo / zen) and icon characters in IME composition render as icons.
- Blind mode is CSS-only; letters keep their true status.
- Typo hints persist across flushes, so the theme's animation plays only on new or changed hints; merge direction comes from the hint's own word.
- A replaced typo on a tab/newline isn't faded; a typed tab/newline is.

From config (C1; the config bus went in C4):

- A key that fails to apply during a whole-config apply holds its default in the store (it used to hold the rejected value).
- A whole-config apply runs store effects once, before failed keys are re-saved (they used to run after it).

From joining-script dots (T2): break joining is gone. With the dots typed effect, joining-script letters stay inline (joined) when typed, and each draws its own dot.

- Typed words keep their joined width and wrap like untyped text; a word that wrapped mid-word gets its dots on every line.
- Dots sit on their letter's glyph, `0.4em` as in other scripts (was a fixed `0.4em` slot per letter), so they can overlap on narrow letters.
- The shrink animation matches other scripts but shows the letter's standalone form (a `::before` copy from the letter's new `data-char` attribute); the text stays joined before and after.
- The `broken-joining` and `needs-wrap` word classes are gone.

From the caret boundary (T3):

- The caret hides as soon as a test ends, in every mode (it used to hide at once only when the time ran out, otherwise after the fade out).
- A window resize no longer shows the caret while the words input is out of focus.
- The caret stops blinking on the frame typing applies focus mode, with the letters, instead of synchronously on input.
- Caret debug (dev options) outlines the pace caret for as long as it's on.
- Seam bug fixed: in tape mode, the caret sits on its letter in a word whose direction differs from the test's (it was up to ~105px off, ~194px in word tape). The tape scroll itself is unchanged: in letter tape such a word still moves by its typed letters' width.

From monkey power (L3):

- With smooth caret on, sparks start where the caret is heading, not where its animation is on that frame.
- With the caret style off, sparks start where the caret would be (they used to start where the caret last was before it was turned off).
- A restart stops the shake when it begins, not once the old test has faded out.
- Monkey power runs only on the test page: leaving it drops the sparks in flight and stops the shake at once.

From the engine state (T6a):

- Live acc and burst update on the frame after the keystroke or word, not synchronously.
- Live acc is always rounded to 2 decimals before the display floors it (the timer's write each second used to be unrounded, so it could show 1% lower for a second).

From restarts via the config flag (T6b):

- Changing any test setting on the test page restarts the test, wherever it's changed (settings page, presets, commandline, URL). New restarts: min speed/accuracy/burst (and their custom values), strict space, stop on error, code unindent on backspace, polyglot languages, difficulty (also on `nosave` writes), funbox from anywhere.
- A test settings change during a restart is no longer lost: it supersedes the generation in progress, or restarts the new test while it fades in. Other requests (tab, restart button) during a restart are still dropped.
- While a restart fades the old test out, its rendered words stay as they were; the new test is generated meanwhile.

From the finish split (T6c):

- The test counts as finished on the finish keystroke, not after the words' fade-out: input stops there, keys still held are released with estimated keyups and later events (eg. the last key's real keyup) are dropped, and result-screen state (`isTestFinished`, the fart reverb) switches at once. The result is built during the fade-out, not after it.
- The ads hidden on the test page (vertical and footer) show once the test has faded out on finish (`isTestFadedOut`: spinner or result) until a restart swaps the new test in, and when navigating they follow the page on screen (`getVisiblePage`), switching once the old page has faded out. Before, they followed the finished phase and the route, switching at the finish keystroke and at the start of a navigation. What the test page shows (test, spinner, result) is TestPage's own state.

From user data (U1):

- Resetting PBs updates the PBs shown straight away (the reactive copy used to keep the old ones).
- User changes (name, Discord unlink, streak offset, quote rating, favourite quote, profile) show at once and roll back if the request fails; they used to show only after the request.
- The account page's activity calendar updates after a test without a reload.

From the auth provider interface (U8a):

- A Google or GitHub sign-up no longer sets the Firebase display name.
- Its verification email comes from our server (skipped when the account is already verified), and a failed send no longer cancels the sign-up.

From commandline metadata (C5): generated config commands use the settings labels (`displayString`, `optionsMetadata`).

- Renamed commands: Minimum speed → Min speed, Minimum accuracy → Min accuracy (both get a "minimum" alias), Sound on click/error → Play sound on click/error, Pace caret mode → Pace caret, Live progress color/opacity → Timer color/opacity (a "progress" alias), Key tips → Show key tips, Out of focus warning → Show out of focus warning.
- Renamed options: key tips, out of focus warning and caps lock warning show/hide (were on/off); error sound 4 "missed punch" (was "punch miss"); layout "default" (was "off"); random theme "favorite" (was "fav"); pace caret "tag pb" (was "tagPb").
- Kept commandline labels: blind mode on/off (settings shows a blank "on" for button height), quote length, sound volume, font family and keymap layout (no settings label of their own to share).

## Settled decisions (grilling, 2026-10-24)

| # | Decision |
|---|---|
| Q1 | DOM-free test engine is part of the final state |
| Q2 | Caret internals decided in T3: reactive style, visibility and blinking; movement on a private imperative handle (see Carets) |
| Q3 | Single config store; mutable config and config bus deleted |
| Q4 | No global event buses; `createEvent` only for local use |
| Q5 | Superseded by Q22, then reinstated by Q30, then superseded by Q31: the user is a session query |
| Q6a–c | `data-ui-element`/`-state`/`-variant` is the theme API; bundled CSS moved over per PR; legacy selectors removed in one announced step |
| Q7 | Test-page harness is the main test seam |
| Q8 | Tribe lands after everything else is Solid |
| Q9 | Spec and roadmap live in `docs/specs/solid-monkeytype/`, committed; no tracker |
| Q10 | `<letter>` becomes `<span data-ui-element="letter">`, in CL3; T1 adds the attributes to the old tag |
| Q11 | Engine owns its state module |
| Q12 | All styling to Tailwind; SCSS only for keyframes and `data-ui-*` base styles |
| Q14 | Lint rules land when each layer is clean |
| Q15 | Keep the one synchronous overflow check unless something clearly better appears |
| Q16 | Restarts driven by `changeRequiresRestart` (restart-required settings); test settings; apply while faded out; one merged restart |
| Q17 | Synchronous in-memory getters for small collections; active tags read at finish (tags are live); large reads async |
| Q17b | Cheap synchronous `finish()`; result computed after a paint (keeps the finish keystroke cheap); a delayed CSS spinner painted before the result renders, so it shows only when that's slow; saving as separate state |
| Q18 | Listed, recorded behaviour changes allowed in conversion PRs |
| Q19 | Funboxes are DOM-free engine plugins plus one Funbox component |
| Q20 | Critical-path order as in the roadmap |
| Q21 | Server-provided HTML stays as a sanitized `innerHTML` allowlist |
| Q22 | (Collection part superseded by Q30) Single-row user collection replaces the mutable snapshot and its mirror; row = today's snapshot; test activity plain data; tags etc. stay separate |
| Q23 | (Query part superseded by Q31) Imperative `loadUserData()` (no query); signed out = no user (no default user); fetch failure = error, no user; sign-in waits for the user |
| Q24 | Named write functions only: direct writes for server-side effects, optimistic actions for user changes; no setters for server-owned flags |
| Q25 | U1 adds the user store and converts all writers; a read-only `DB.getSnapshot()` shim stays until readers move, then is deleted |
| Q26 | Quote ratings stay in the user as an optimistic action; #7717 closed |
| Q27 | One `getUserData()` read: reactive in components, synchronous elsewhere. Q31 adds `useUser()` for status |
| Q28 | (Collection mirror superseded by Q32) Same one-getter pattern for tags, presets and custom themes (replaces their live-query hooks); results stay async. `__nonReactive` goes by rewriting its old-style callers, then deleting it |
| Q29 | Auth bus deleted entirely; the user-data load is state (loading/loaded/failed) plus `reloadUserData()` beside the auth signal, read by the router |
| Q30 | (Superseded by Q31) The user is one Solid store in `states/user.ts`, not a collection: no sync source, the collection needed a mirror store anyway, TanStack optimistic transactions hide concurrent direct writes. Same API (`getUser()`, named writes, hand-rolled optimistic actions with field-level rollback) |
| Q31 | (2026-11-12, #8568) The user is a TanStack Query, not a store: a session query (`createSessionQuery`, user-scoped key, cleared by the sign-out reset, never stale or refetched, `networkMode: "always"`) in `queries/user.ts`, which owns everything about the user. `getUserData()` reads the cache through a trigger (no store copy); `useUser()` for status; actions are TanStack mutations (`optimisticMutation`) with the same field-level rollback. Why: Query gives the load lifecycle (status, reset on sign out, dedup) that the store rebuilt by hand. Tags, presets and custom themes follow (Q32) |
| Q32 | (2026-11-12) Tags, presets and custom themes become session queries, superseding U5's getters over collection mirrors: tags a list query beside the user, reading the user endpoint through `fetchUserFromApi` like the user query and filter presets (one shared request), presets and custom themes each a `createSessionQuery`; getters keep Q28's read shape. A session query is a record or a list; a list names its items' id, and mutations roll back by field or by id from that shape. Roadmap U5a–U5d; #8564 closed |
| Q33 | (2026-11-11) Elements only through refs: no selector queries in app code, scoped ones included; imperative measuring and writes on refs stay; `closest()` from a handed element allowed; `dev/` and tests exempt. Letters get refs in T4b, `LETTER_SELECTOR` goes |
| Q34 | (2026-11-19, T6b) Restart is fade out → generate → fade in, but only the UI knows about the fades: the engine generates at once (newest settings change supersedes), commits a test id and goes `idle`; TestPage swaps the new test in once its fade-out ended and the test is ready. What's on screen (`isResultScreen`, `isRestartAnimating`) is UI state owned by TestPage; input waits for the test to have entered |
| Q35 | (2026-11-20) Every step builds the Solid way, not a straight port; stepping stones only to split work or unblock conversions, each with a `Stepping stone:` comment naming its replacing step (zero left at CL4). test-logic dissolves (T8): restart, generation, result work and the full save (API included) go into the engine; UI side effects become effects in their owners; the page-mounted signal is final UI state. `focusWordsEvent` and `textInsertedEvent` stay; `skipBreakdownEvent` becomes a header command (H6). Integrations folder in L13 |
| Q36 | (2026-11-27, T7) Dropping the wrapper's attach wait alone broke the test page (first layout measured detached, words input unfocused) and profile search autofocus: `createSwitchTransition` (out-in) builds the next child at once and holds it detached through the old one's exit. Fixed at the switcher, not per component: `AnimeSwap` builds the next child only once the old one is out of the DOM (a key changing during an exit builds only the last). Rejected: pages waiting on `getVisiblePage()` (shared components like `DataTable` and `Setting` don't know their page, every measurer must opt in), a Page context accessor (same opt-in), keeping the delayed mount (fails story 65) |

EventLog (grilling, 2026-10-26):

| # | Decision |
|---|---|
| E1 | Engine owns the log, pressed keys and `logTestEvent` (a command); key-code helpers move to input |
| E2 | Raw event arrays stay plain; engine exposes derived signals (current input, live stats, frozen log); frozen log replaces `lastEventLog` in the test state module |
| E3 | Log is the engine's input truth; input also writes typed input to the render buffer; render reads only the render store |
| E4 | Context: setting-derived fields from test settings, words/Korean status from engine words, bailed out at freeze |
| E5 | Every live tally gets a parity test against its pure function; hot paths move to tallies only if profiling demands |
| E6 | Funbox hooks receive input as arguments |
| E7 | Freeze after force-releasing keys, later events dropped; restart resets the live log, frozen log lives until the next finish |
| E8 | Version bump only on shape change |
| E9 | Roadmap: T6a ownership, T6b context, T6c freeze, T3 render reads input from render store, L2 funbox hook args, EP4 parity tests |
| E10 | Korean status stays a test-level boolean in the context after EP3, unless stats need it per word (then per word plus a version bump) |

## Further Notes

- Current state (2026-10-24, master @ 34efffaa6): all pages, modals, commandline UI, layout and routing are Solid. About 68 DOM-wrapper query calls remain across 23 files, mostly in the test. The mutable config has about 539 references in 58 files; there are 11 config-bus subscribers; about 37 files import the user snapshot modules. 52 bundled themes target `#words`, `.word`, `letter`, `#caret` and similar.
- Open PRs: #8507 (Words owns its layout) is current and is the first step on the critical path. #8031 is superseded by master and can be closed. #7373 (snapshot store) and #7717 (quote-rating collection) are superseded by the user store (U1) and can be closed. #7787 (word direction) should be redone on the render store. #8490 (app-shell test speed-up) is low-risk and helps the harness seam.
- The `newtribemerge` branch (about 14k lines) depends on deleted modules (old router, page controller, mount).
- Related memory/decisions: input detached from render (buffer plus shared rAF flush), event-log replay constraint, Words letter display deviations, tribe migration decisions.
- Glossary terms used: page, test page, page fade, loading page/bar/step, blocking vs background data, typo hint, merged typo hint, line jump, tape mode, tape scroll. Added to the glossary: **test mode**, **funbox**, **finish**, **fail**, **result**, **active tags**, **pace caret**, **focus mode**, **test settings**, **restart-required setting**, **theme attributes**. Test engine, render store and layout pass are code-structure terms defined in this spec, not glossary terms.
