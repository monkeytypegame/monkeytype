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

- [x] **Results aren't saved, for anyone** (client branch, backend). Done:
      `addResult` and `API_PATH_OVERRIDE` are restored from master, so every
      result is saved again. Tribe races save `tribe: true` on the result, and
      the account page filters by it.
- [ ] **Try it in a browser**, client and server together, on
      `newtribemerge` and master. None of these has been tried yet:
  - The queue screen, and reconnecting past the line.
  - Leave a room, and disconnect mid-race then finish and restart: your own
    settings and custom text are back. Reload in a room.
  - Leave the Tribe page: no error. Restart the server during a race: the
    warnings show while typing.
  - Create a room. Stop the server while joining matchmaking, reconnect.
  - Zen mode: create a room from it, switch to it as leader. Over 24 hours or
    100,000 words as leader.
  - An infinite race down to its last racer, and "Waiting for everyone's
    results" after a race.
  - The menu's title and text.
- [ ] **Ship the server and client together.** Both are version 26.12.29,
      committed, not pushed.
  - Deploy the backend before the frontend: the frontend saves the Tribe
    settings in the config, which an older backend refuses.
  - The infrastructure repo goes with the server: pull it on the droplet
    before `pnpm release`. Pushing it deploys the monitoring part by itself.
  - After the deploy, `ss -ltn '( sport = :2095 or sport = :9464 )'` shows
    `127.0.0.1` for both, and Tribe's logs and metrics still reach Grafana.
- [x] **A crafted result can stop anyone from joining a room** (server).
      Done: `ResultSchema` (`src/schemas/result.ts`) refuses numbers out of
      range: `acc` and `consistency` 0 to 100, `wpm` and `raw` 0 to 1,000,
      `testDuration` 0 to 24 hours and a minute, `charStats` whole numbers
      from 0, chart values from 0. zod already refused NaN and Infinity. The
      caps sit above the plausibility check's (350 wpm, 420 for 10 words), so
      that check still marks a fast result invalid instead of it being dropped.

## Fix before launch

- [ ] **Reboot the live droplet** (operations). A kernel update has been
      waiting since before 2026-12-17 (`/var/run/reboot-required`). Best with
      the deploy, both end every race.
- [x] **Other sites can open websockets to Tribe** (server). Done: engine.io's
      `allowRequest` refuses origins that aren't in `ALLOWED_ORIGINS`
      (`src/server/origin-check.ts`). Clients without an origin aren't pages
      and still connect.
- [x] **Signed-in racers can be removed for a slow save** (client, server).
      Done: the server waits up to 12 s for results (`resultsMaxWaitMs`),
      longer than the save's 10 s timeout, and the client says it's waiting
      for everyone's results. The result is still sent after saving.
- [x] **Joining a room overwrites the player's own settings** (client). Done:
      a room's settings and custom text are never saved, and the player's own
      come back after the room, leaders' too (`tribe/own-settings.ts`).
- [x] **Error and restart messages are hidden in focus mode** (client). Done:
      Tribe's connection errors and the server's errors are `important`.
- [x] **Leaving the Tribe menu shows a red "Disconnected: You left tribe."
      error** (client). Done: our own disconnect shows no error.
- [x] **Requests can hang** (client, server). Done: they fail after 10 s or on
      a disconnect (`tribe-socket/request.ts`); connecting, joining and
      creating then offer to reconnect. `room_create` answers.
- [x] **The client lets a leader set a time or word count over the server's
      limits** (client). Done: refused in a room, cut to the limit when
      creating one (`tribe/config-limits.ts`). Zen mode, which the server
      doesn't accept either, is refused too; a room created from it uses time.
- [x] **The Tribe menu says results aren't saved** (client). Done: new text and
      title. It still says beta, on purpose.
- [x] **Infinite races only end if the last racer's client agrees** (server).
      Done: the race ends 3 s after asking. Two modified clients in one race
      can still keep it going.
- [x] **Take Docker's port proxy out of the path** (server, infrastructure).
      Done, not deployed: the container uses host networking and listens on
      `LISTEN_HOST`, 127.0.0.1. An image from before that setting listens on
      every interface, with only the firewalls in front.
- [x] **Alert when the server is nearly full or players queue**
      (infrastructure). Done, not deployed: `TribeNearlyFull` (1,200 players)
      and `TribePlayersQueuing`, both after 5 minutes, to Discord. 1,200 is
      80% of `maxPlayers`: change both together.

## Soon after, or alongside

- [x] **Nothing new starts during the restart warning** (server). Done:
      creating a room, joining matchmaking and starting a race are refused for
      those 60 s (`src/utils/restarting.ts`).
- [ ] **CI** (not for now) that runs build, lint, tests and the audit, for both repos. Today
      only local pre-push hooks do.
- [x] **Documented `.env.example`** and startup validation of the env (server).
      Done: every setting is checked on start (`src/utils/settings.ts`), a bad
      one stops the server with a message naming it.
- [x] **Clean up.** Done: the dead server and client files, `pino-pretty` out
      of the production image (`pnpm audit --prod` is clean), no socket.io
      client or `X-Powered-By` from the server, the broken `deploy-dev`
      script, the leftover `console.log`s, `createTribeRoom` on `window` and
      the `#devButtons` styles.
- [x] **Bun and the message limit** (server). Not a problem: Bun 1.5 closes a
      connection by itself as soon as it announces a message over the limit.
      The workaround for 1.3 and its false warning are gone, a test checks
      real Bun.
- [x] **Modify the Tribe sounds** (Miodec, client). Done: 20 new sounds,
      written by `frontend/scripts/tribe-sounds.ts`, and a setting to turn
      them off.
- [x] **Tribe sounds follow the volume setting** (client). Done: it's applied
      to every sound from the start, also with the click and error sounds off.
- [x] **Phones** (client). Done: below 721px the menu, lobby, result screen
      and room settings fit; the results table keeps the standings and the
      wpm. Checked at 375px in the built-in browser, not on a real phone nor
      with its keyboard open.
- [x] **Screen readers** (client). Done: the leader's cog, the room name and
      the chat input have names, new chat messages are read out. Not tried
      with a real screen reader.
- [x] **Room cleanup** (server). Done: one state change at a time (two players
      finishing together could end the race twice), one recheck after anyone
      leaves, the race moved to `race.ts` and its ranking to
      `race-results.ts`. Load tested locally under Bun, 300 players.
- [x] **Latency metrics** in monitoring (server, infrastructure). Done, not
      deployed: the share of race updates sent on time (alerts below 90%, about
      97% is normal) and the players' ping round trip, both on the Tribe
      dashboard. Deploy the server first, the graphs are empty until then.
- [x] **`setReady(false)` and `setChatting(false)` broadcast to everyone, for
      every player** (server). Done: around a race they're reset silently, the
      room's one combined update already has them.
- [x] **Matchmaking joins run one at a time and scan every room; the public
      room list and `system_stats` scan everything** (server). Fast enough, left
      as it is. Measured 2026-12-28 on an M5 Max under Bun with 1,500 rooms of
      one player, the worst case: a whole join 0.08 ms, the stats 0.04 ms, a
      search 0.03 ms. The room list now stops at a full page.

## Launch switch

- [ ] **Add `https://monkeytype.com` to `ALLOWED_ORIGINS`** on the server and
      turn Tribe on on the site.

## After launch

1. **The invite code's hover colour** can be invisible on some themes.
2. **Shard if one core is outgrown**: one process per core, each room in one
   process. The droplet kept up with about 1,700 racing, `maxPlayers` is 1,500:
   not before `TribeNearlyFull` alerts regularly.
3. **Deploys end every race still running after the 60 s warning** (server,
   infrastructure). Plan: restart as soon as the last race or match ends, after
   5 minutes at most, with a 10 s warning. Needs a longer `stop_grace_period`
   in `tribe/compose.yml`. Not two versions side by side: friends could land on
   different servers.

## Done

**Server**

- socket.io 4.8.4 (engine.io 6.6.13, ws 8.23.3), express 5.3.0, zod 4.6.7;
  `pnpm audit --prod` down from 1 critical and 15 high to none.
- An error in a room's timers, a result or a disconnect ends only that room
  (`RoomEntity.contain`); one user's error removes only that user. A bad
  outgoing event is logged and not sent.
- The firewall only lets Cloudflare reach port 443, and nginx sets
  `CF-Connecting-IP`. Checked on the live server 2026-12-17; both firewalls
  again on 2026-12-28 (only 22 and 443 open, SSH by key only).
- Messages over 48 KB are refused, also under Bun. Room names over 100
  characters are refused before the profanity check (a long one froze the
  server). Strings and arrays the server accepts have limits: `minWpm`,
  `minAcc`, `minBurst`, custom text (1,000 words, 5,000 characters), a
  result's reason messages, its charts.
- A timed result shorter than its time is refused (a fake early one ended
  everyone's race). Only racers' results and ticks count.
- Matchmaking results are sent once when a racer sends none; a lone waiting
  matchmaking player is moved into another waiting room of the queue (on
  master, not released; the client follows the move on `newtribemerge`); the
  race ends when the last unfinished racer leaves; `readyCheck` runs after
  every removal.
- Blocked `room_join` and `matchmaking_join` get an answer. IPv6 is grouped by
  /64 for every per-IP limit and ban; signed-in players get one connection.
  Invalid payloads are logged as warnings, without the payload.
- A destroyed room enters no new state; `removeUser` checks the room; up to
  12 s grace for results after a force finish.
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
- The four Tribe settings are kept on page load.
- The 3 s no-keypress rule only applies to Tribe races, not to normal tests
  started with an IME (committed, not released).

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
