import { getDefaultConfig } from "../../src/ts/constants/default-config";
import type { AdminRoomDebug } from "../../src/ts/tribe/tribe-admin";

const now = Date.UTC(2026, 0, 2, 3, 4, 5);

/** A race under way, with one racer. */
export const debugRoom: AdminRoomDebug = {
  now,
  version: "26.12.31",
  id: "abc123",
  name: "Friday races",
  type: "custom",
  isPrivate: true,
  state: "RACE_ONGOING",
  isChangingState: false,
  createdAt: now - 600_000,
  stateSince: now - 60_000,
  timers: { finish: 12, isEndingLastRacer: false },
  config: {
    ...getDefaultConfig(),
    mode: "words",
    words: 50,
  } as unknown as AdminRoomDebug["config"],
  tribeMode: { mode: "single" },
  seed: 1234,
  race: {
    startedAt: now - 60_000,
    updateRate: 100,
    statsRate: 1000,
    wpm: [81.4, 85],
    raw: [82, 90],
  },
  players: [
    {
      id: "socket1",
      name: "ann",
      isGuest: false,
      isLeader: true,
      isSpectating: false,
      isQueued: false,
      connectedAt: now - 700_000,
      status: "racing",
      progress: { wpm: 81.4, acc: 97.2, progress: 42 },
      lastTickAt: now - 1500,
      tick: {
        key: "0",
        count: 312,
        mistakeCount: 7,
        position: [21, 3, 58_500],
        raw: 82,
        afk: false,
      },
      roundTrip: { last: 40, worst: 95 },
      transport: "websocket",
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0",
    },
  ],
  events: [{ at: now - 590_000, text: "ann joined" }],
  chat: [{ at: now - 5000, from: "ann", text: "a <b> c" }],
};
