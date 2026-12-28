# Tribe go-live checklist

Everything left before Tribe goes live on monkeytype.com: the server
(monkeytype-tribe), the client (the monkeytype repo's `newtribemerge` branch)
and operations, in the order to do them. It combines the server's two
checklists and the client's review of 2026-12-17, each item checked against
the code on 2026-12-28. "Per the 17 Dec review" marks the few that weren't
re-checked.

The same file is `GO-LIVE.md` in monkeytype-tribe and `TRIBE-GO-LIVE.md` in
monkeytype. Change both together.

## Blocks launch

- [ ] **Results aren't saved, for anyone** (client branch, backend). The body
      of `addResult` (`backend/src/api/controllers/result.ts`) is commented out
      under `// todo remove`: it answers "Result added" and writes no results,
      XP, PBs, streaks or leaderboard entries. `pathOverride` is hardcoded to
      `""` (`backend/src/api/routes/index.ts:40`), which ignores
      `API_PATH_OVERRIDE`. Neither is on master: restore both from it.
- [ ] **Ship the server and client together.**
  - Server: master has the race tick performance work, Bun 1.5, the admission
    queue and version 26.12.28, not pushed.
  - Client: the queue screen and reconnect token are written and unit tested,
    not committed or tried in a browser. `expectedVersion` is still 26.12.19.
  - Deploy the backend before the frontend: the frontend saves the Tribe
    settings in the config, which an older backend refuses.
- [ ] **A crafted result can stop anyone from joining a room** (server).
      `acc`, `consistency` and `testDuration` have no range in `ResultSchema`
      (`src/schemas/result.ts`). `testDuration: 1e308` becomes `Infinity` when
      rounded and every later `room_joined` fails its schema check; `acc: 1e308`
      wins tie-breaks. Fix: give them ranges.

## Fix before launch

- [ ] **Two matchmaking players can wait forever in separate rooms** (server).
      The fix, moving a lone waiting player into another waiting room, is on
      the server's `mm-room-merge` branch (55b4f38), not master, and conflicts
      with master now. The client already follows the move (`newtribemerge`,
      58add51ca). Rebase it and ship it in the same release.
- [ ] **Other sites can open websockets to Tribe** (server). `ALLOWED_ORIGINS`
      only covers CORS: a websocket from `https://evil.example` connects, so any
      site could make its visitors join as guests. Accounts aren't exposed,
      tickets aren't cookies. Fix: check the origin in engine.io's
      `allowRequest`.
- [ ] **Signed-in racers can be removed for a slow save** (client). They send
      their race result only after it's saved to the account
      (`test/test-logic.ts`, after `await saveResult`), and the server waits at
      most 3 s (`resultsMaxWaitMs`) before removing a racer without one. Fix:
      send it to the room first.
- [ ] **Joining a room overwrites the player's own settings** (client).
      `tribe-config.ts` saves the room's custom text over the player's, and the
      next setting change saves the rest of the room's config,
      `timerStyle: "mini"` included. Keep a copy on joining and restore it on
      leaving or disconnecting. Per the 17 Dec review; no restore code found.
- [ ] **Error and restart messages are hidden in focus mode**, so during races
      (client). Tribe's `showErrorNotification` calls (`tribe.ts`) aren't
      `important`, and focus mode hides the rest. Mark them `important: true`.
- [ ] **Leaving the Tribe menu shows a red "Disconnected: You left tribe."
      error** (client). The old page is still mounted when the check runs.
      Ignore "io client disconnect". Per the 17 Dec review.
- [ ] **Requests can hang** (client, server). The server now answers blocked
      `room_join` and `matchmaking_join`, but the client sets no timeouts and
      `room_create` never gets an answer. Use `socket.timeout(ms)` and clear
      the waiting flags on disconnect.
- [ ] **The client lets a leader set a time or word count over the server's
      limits** (24 hours, 100,000 words). The server refuses the config and
      disconnects the leader. Limit it in the client.
- [ ] **The Tribe menu still says it's a beta and that results aren't saved**
      (client, `TribeMenu.tsx`).
- [ ] **Infinite races only end if the last racer's client agrees** (server).
      `scheduleLastRacerFinish` asks its client to finish; a modified client
      holds the room, or matchmaking queue 3, forever. Force the finish a few
      seconds later.
- [ ] **Take Docker's port proxy out of the path** (server, infrastructure).
      Production goes nginx → docker-proxy → Tribe; at ~1,100 players the
      proxy took about half a core of the two. Run the container with host
      networking (`tribe/compose.yml`), after making the game and `/metrics`
      servers listen on localhost only (`src/index.ts`,
      `src/utils/metrics.ts`): today they listen on every interface.
- [ ] **Reboot the live droplet** (operations). A kernel update has been
      waiting since before 2026-12-17 (`/var/run/reboot-required`).
- [ ] **Alert when the server is nearly full or players queue**
      (infrastructure). `tribe_online_users` and `tribe_queued_users` exist;
      nothing alerts on them.

## Soon after, or alongside

- [ ] **Deploys end every race.** At least refuse new rooms and matchmaking
      during the 60 s warning, and decide on a rollout strategy.
- [ ] **CI** that runs build, lint, tests and the audit, for both repos. Today
      only local pre-push hooks do.
- [ ] **Documented `.env.example`** (`TRIBE_TICKET_PUBLIC_KEYS`, `LOG_LEVEL`,
      `PACKED_PACKETS`) and startup validation of the env (server).
- [ ] **Clean up.**
  - Server: delete `index_old.js` and `src/handlers/exception.ts`; set
    `serveClient: false`; stop sending `X-Powered-By: Express`; move
    `pino-pretty` to devDependencies (the last audit warning, via fast-copy).
  - Client: `frontend/test-commandline.js`, the root `deploy-dev` script (it
    calls a script that doesn't exist), the `console.log`s in
    `utils/random.ts` and `tribe-chart-controller.ts:460`, `createTribeRoom`
    on `window` (`console-globals.ts:33`), unused `#devButtons` styles.
- [ ] **Latency metrics** in monitoring.
- [ ] **`setReady(false)` and `setChatting(false)` broadcast to everyone, for
      every player** (server, `user.ts`): 2,500 messages at the end of a race
      in a room of 50. Send only when the value changes.
- [ ] **Matchmaking joins run one at a time and scan every room; the public
      room list and `system_stats` scan everything** (server). With 1,500
      players at most that's a few hundred rooms, fine for launch.

## Launch switch

- [ ] **Add `https://monkeytype.com` to `ALLOWED_ORIGINS`** on the server and
      turn Tribe on on the site.

## After launch

1. **Allow only one state change at a time** in `RoomStateMachine`: its hooks
   start work without waiting for it, the root of the repeated results bug.
2. **Re-check the room in one place after anyone leaves**: the race-over check,
   `readyCheck` and `endRaceIfLastMember` run from different places.
3. **Split up `room.ts`**: move the race and its timers into their own module.
4. **Phones**: the Tribe pages don't adapt to small screens.
5. **Screen readers**: label the leader's cog button and the room name and
   chat inputs, announce chat (`aria-live`).
6. **Tribe sounds ignore the volume setting**, and the invite code's hover
   colour can be invisible on some themes.
7. **Shard if one core is outgrown**: one process per core, each room in one
   process.

## Done

**Server**

- socket.io 4.8.4 (engine.io 6.6.13, ws 8.23.3), express 5.3.0, zod 4.6.7;
  `pnpm audit --prod` down from 1 critical and 15 high to 1 moderate.
- An error in a room's timers, a result or a disconnect ends only that room
  (`RoomEntity.contain`); one user's error removes only that user. A bad
  outgoing event is logged and not sent.
- The firewall only lets Cloudflare reach port 443, and nginx sets
  `CF-Connecting-IP`. Checked on the live server 2026-12-17.
- Messages over 48 KB are refused, also under Bun. Room names over 100
  characters are refused before the profanity check (a long one froze the
  server). Strings and arrays the server accepts have limits: `minWpm`,
  `minAcc`, `minBurst`, custom text (1,000 words, 5,000 characters), a
  result's reason messages, its charts.
- A timed result shorter than its time is refused (a fake early one ended
  everyone's race). Only racers' results and ticks count.
- Matchmaking results are sent once when a racer sends none; the race ends
  when the last unfinished racer leaves; `readyCheck` runs after every
  removal.
- Blocked `room_join` and `matchmaking_join` get an answer. IPv6 is grouped by
  /64 for every per-IP limit and ban; signed-in players get one connection.
  Invalid payloads are logged as warnings, without the payload.
- A destroyed room enters no new state; `removeUser` checks the room; up to
  3 s grace for results after a force finish.
- Race ticks are sent straight to each websocket and skip the outgoing schema
  check; every other outgoing event is still checked. Rate limits are counted
  synchronously.
- Capacity: one instance, 1,500 players in at once (`maxPlayers`), the rest
  wait connected in a queue with their place and an estimated wait
  (`src/server/admission.ts`). A player who was in skips the line with a
  reconnect token for 10 s after a drop, and replaces a connection the server
  hasn't seen drop yet. 10,000 connections in total (`maxConnections`). Custom
  rooms hold 50, spectators included.

**Client**

- Tribe sounds load on connecting to Tribe, not on every page.
- The three Tribe settings are kept on page load.
- The 3 s no-keypress rule only applies to Tribe races, not to normal tests
  started with an IME (written, not committed yet).

## Measurements

Load tests, everyone racing, rooms of 10 unless noted:

- **Production droplet** (AMD EPYC 9555P, 2 vCPU, 4 GB), after the
  performance work and on Bun 1.5, 2026-12-27/28: one core, no Docker port
  proxy, players over SSH tunnels held to the other core. Fine up to 1,690
  (96% CPU, 92% of updates sent); behind at 1,900 (82%) and 2,530 (47%).
  Nobody was dropped and no room failed. With the port proxy and the tunnels
  sharing the cores, it fell behind at about 900.
- **Same droplet before the performance work**, 2026-12-17, rooms of 5: 990
  players took 77% of a core; updates slipped from about 1,400.
- **M5 Max**, after the performance work: about 3,400 in rooms of 5 or 10.
  Back to back at 990 players: Bun 1.3.10 52% of a core and 270-410 MB, Bun
  1.5 47% and 100 MB. Before the work, 900 players took 60%.
- **Bandwidth by room size** (Mac, 2,500 players, 2026-12-17): rooms of 10
  17 MB/s, of 50 77 MB/s, of 100 116 MB/s, about a full 1 Gbit/s link. The
  reason custom rooms stop at 50.

## Checked and fine (2026-12-17)

- **Live server**: healthy, no crashes or restarts, no errors logged; only the
  game and `/health` are reachable from outside; SSH takes keys only; the
  origin certificate is valid until 2036. Docker waits 70 s on shutdown, longer
  than the 60 s warning.
- **Alerts**: Tribe down, a slow event loop and many errors alert, and their
  metrics work under Bun.
- **Tickets**: ES384 only, with audience, expiry and subject required; the
  dev key is only trusted in development; a bad ticket makes a guest; tickets
  are never logged.
- **Permissions**: leader-only routes check the leader, matchmaking rooms
  refuse player actions, dev routes and the admin page exist only in
  development.
- **Packet decoder**: nesting capped, no `__proto__` pollution, fake lengths
  don't allocate, reserved events blocked.
- **Chat and names**: escaped and capped, safe characters only; IPs and uids
  are never sent to players.
- **Memory over time**: rate-limit entries expire, rooms, players and bans are
  removed when done, metric labels are fixed.
- **Client**: nothing connects to Tribe until it's opened; production uses
  `https://tribe.monkeytype.com` with binary packets; reconnecting is a button
  (no reconnect flood), rejoins the room, and the waiting screen explains
  each reason it can't connect; losing the connection mid-race turns the race
  into a normal test; listeners and timers are cleaned up; normal tests only
  change inside a Tribe room.
