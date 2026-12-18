# Tribe go-live: client

A review of the `newtribemerge` branch before Tribe goes live on
monkeytype.com, 2026-12-17. It only read the code; nothing was changed. The
server's list is `GO-LIVE-2.md` in the monkeytype-tribe repo.

"Checked" means the code was confirmed by hand in the review. "Reproduced"
means a test showed it. The rest comes from reading the code.

## Blocks launch

- [ ] **Results aren't saved, for anyone.** The whole body of `addResult`
      (`backend/src/api/controllers/result.ts:202`) is commented out under
      `// todo remove`. It returns "Result added" and writes nothing: no
      results, XP, PBs, streaks or leaderboard entries. The branch also sets
      `pathOverride = ""` (`backend/src/api/routes/index.ts:39`), which
      ignores `API_PATH_OVERRIDE`. Neither is on master: restore both from it.
      Checked.
- [ ] **Every visitor downloads about 1.6 MB of Tribe sounds.**
      `tribe/tribe-sound.ts` creates 10 `Howl`s when it loads, and howler
      preloads them. It loads on every page, through `index.tsx` →
      `console-globals.ts` → `tribe/tribe.ts`. Create them on first `play()`.
      `finish_win` also uses a relative path (`./sound/…`), so it fails on
      pages like `/tribe/<code>`. Checked.
- [ ] **Every page load resets the three Tribe settings and saves the
      config.** `tribeDelta`, `tribeCarets` and `tribeSavePractice` are
      `isBlocked` while Tribe mode is "disabled" (`config/metadata.tsx`), and
      it always is when the config loads at boot, before the server
      configuration (`boot.ts`). `applyConfig` (`config/lifecycle.ts:84`) then
      resets them and queues a config save. Players can't keep these settings,
      and signed-in users send an extra config save. If the frontend ships
      before a backend that knows these keys, that save fails with a "Failed to
      save config" error. Don't block preference keys (hide them in the UI
      instead), and deploy the backend first. Reproduced.

## Should fix

- [ ] **A normal test started with an IME (Japanese, Chinese) ends after 3
      seconds** if the first word takes longer than that to commit
      (`test/engine/test-timer.ts:259`). The rule for Tribe races that started
      without a keypress applies to every test. Only do it when
      `isTribeTest()`. Checked that it isn't limited to Tribe.
- [ ] **Joining a room overwrites the player's own settings.**
      `tribe-config.ts:89` saves the room's custom text over the player's own.
      The room's config is applied without saving, but the next setting change
      of any kind saves all of it, `timerStyle: "mini"` included. Nothing
      restores the player's config on leaving. Keep a copy on joining and
      restore it on leaving or disconnecting. Checked.
- [ ] **Server-restart and error messages are hidden in focus mode**, so
      during a race. Tribe shows them with `showErrorNotification` without
      `important` (`tribe.ts`), and `Notifications.tsx:66` hides everything
      that isn't important in focus mode. They show up after the race, once
      the server is already gone. Mark Tribe's error notifications and the
      disconnect message `important: true`. Checked.
- [ ] **Leaving the Tribe menu shows a red "Disconnected: You left tribe."
      error** that stays until it's closed. When the page changes, the old page
      is still mounted, so the check for being on the Tribe page passes
      (`tribe.ts:532`, `TribePage.tsx:31`). Ignore "io client disconnect".
- [ ] **The screen can get stuck when an answer never arrives.** The server's
      rate limiter drops events without answering, and socket.io-client
      doesn't give up on pending answers when it disconnects. A stuck
      matchmaking join leaves its buttons disabled until a reload. A stuck room
      join leaves the "Joining room" screen up with no button. Room creation
      has no answer at all. Use `socket.timeout(ms).emit(...)` and clear these
      flags on disconnect. Example: `room_join` allows 20 a minute per IP, so
      about 10 of a class of 30 on one school network get stuck opening the
      invite link. Consider raising that limit too.
- [ ] **Signed-in racers can be removed from the room for a slow save.** They
      send their race result only after the result is saved to the account
      (`test-logic.ts:937`), and after a race ends on time the server waits 3
      seconds before removing anyone without a result. Send the race result
      first, or wait longer on the server.
- [ ] **The Tribe menu still says it's a beta** (`TribeMenu.tsx:197`):
      "things will break, the server will go down randomly. Results are not
      saved here." Results are saved.

## Minor

- **Debug leftovers:**
  - `frontend/test-commandline.js`.
  - A `deploy-dev` script in the root `package.json` that calls a frontend
    script that doesn't exist.
  - `console.log` in `utils/random.ts:6` (it also uses up a random number) and
    in `tribe-chart-controller.ts:460`.
  - `createTribeRoom` on `window` in production (`console-globals.ts:33`).
  - Unused `#devButtons` styles.
- **Tribe sounds ignore the sound volume setting.**
- **Phones:** the Tribe pages don't adapt to small screens (fixed grids and
  heights), so they're cramped at 375 px wide.
- **Screen readers:**
  - The leader's cog button on each player has no label
    (`TribeUserPills.tsx:91`).
  - The chat isn't announced (`aria-live`).
  - The room name and chat inputs have no label.
- **Themes:** hovering the invite code colours it with the room's colour,
  which can be invisible on some themes.

## Checked and fine

- **Nothing connects to Tribe until it's opened:** the socket doesn't connect
  by itself, and `/tribe` redirects home while Tribe is turned off.
- **The server address:** production builds use `https://tribe.monkeytype.com`
  with binary packets, and the site's headers don't block the connection.
- **The protocol copy and version match the server:** the packet format is the
  same as the server's apart from the header, and `expectedVersion` is
  26.12.19 on both sides.
- **XSS:**
  - Chat is escaped on the server.
  - Player and room names only allow safe characters.
  - Everything else is rendered as text.
- **Reconnecting:**
  - Reconnecting is a button, not automatic, so a server restart doesn't cause
    a flood of reconnects.
  - The room is rejoined after reconnecting.
  - The waiting screen explains each reason it can't connect: down, full, too
    many connections, outdated version.
  - Losing the connection mid-race turns the race into a normal test.
- **Cleanup:** listeners and timers are cleaned up.
- **Normal tests:** apart from the IME issue above, they only change behaviour
  inside a Tribe room.
- **Tests:** the 233 Tribe tests pass.
