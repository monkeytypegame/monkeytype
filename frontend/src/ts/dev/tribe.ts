// Tribe helpers behind `window.__mt.tribe`: read a room and play its races
// from a browser tab, one tab per player.
import * as TribeState from "../states/tribe";
import { getCurrentInput } from "../test/engine/events/data";
import { getActiveWordIndex, isTestFinished } from "../test/engine/state";
import { words } from "../test/engine/test-words";
import { typeChar } from "./typing-driver";
import {
  getSimulatedPing,
  setSimulatedPing,
} from "../tribe/tribe-socket/simulated-ping";

type RaceTyping = {
  wpm: number;
  status: "waiting" | "typing" | "done" | "stopped" | "gave up";
  wordsTyped: number;
};

let typing: RaceTyping | undefined;
let stopRequested = false;

const sleep = async (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The room as this tab sees it: ids, states and flags in plain values, plus
 * the progress of `typeRace`.
 */
function state(): Record<string, unknown> {
  const room = TribeState.getRoom();
  return {
    client: TribeState.getClientState(),
    view: TribeState.getTribeView(),
    self: TribeState.getSocketId(),
    room:
      room === undefined
        ? undefined
        : {
            id: room.id,
            type: room.type ?? "custom",
            queue: room.queue,
            state: room.state,
            tribeMode: room.tribeMode.mode,
            users: Object.values(room.users).map((user) => ({
              id: user.id,
              name: user.name,
              isLeader: user.isLeader === true,
              isReady: user.isReady === true,
              isTyping: user.isTyping === true,
              isFinished: user.isFinished === true,
              health: user.health,
              wins: user.wins,
            })),
          },
    match: TribeState.getMatchStatus(),
    eliminated: TribeState.getEliminatedMembers().map((user) => user.name),
    matchmaking: {
      waiting: TribeState.isMatchmakingWaiting(),
      practice: TribeState.isMatchmakingPractice(),
      spectating: TribeState.isMatchmakingSpectating(),
    },
    typing: typing === undefined ? undefined : { ...typing },
  };
}

// the race has started for this tab and its words are generated
function canType(): boolean {
  return (
    TribeState.isRaceActive() &&
    TribeState.getSelf()?.isTyping === true &&
    words.length > 0
  );
}

/**
 * Plays the next race of this tab's room: waits for it to start (up to
 * `waitMs`, default 60s), then types its words correctly at `wpm` (default
 * 80, ±15% per key) until the test finishes, `maxWords` are typed or
 * `stopRace()`. Input typed before the race lets it in is dropped, so the
 * first key repeats until it lands. A hidden tab types in bursts about once a
 * second (its timers are throttled), keeping the pace; the slow timer fail
 * is off in the tab until reload. Resolves when done: don't await a whole
 * race in one 45s script; start it, then poll `state().typing`. Fast or
 * robotic typing trips the anticheat; under ~150 wpm is safe.
 */
async function typeRace(
  options: { wpm?: number; maxWords?: number; waitMs?: number } = {},
): Promise<RaceTyping> {
  const { wpm = 80, maxWords = Infinity, waitMs = 60_000 } = options;
  const current: RaceTyping = { wpm, status: "waiting", wordsTyped: 0 };
  typing = current;
  stopRequested = false;
  const msPerChar = 12_000 / wpm;
  // a hidden tab's throttled timers would fail its race as a slow timer
  // (until reload, as the dev options modal's switch). Lazy: the timer
  // loads animejs, which the debug handle's jsdom tests stub
  (await import("../test/engine/test-timer")).disableSlowTimerFail();

  const end = (status: RaceTyping["status"]): RaceTyping => {
    current.status = status;
    return { ...current };
  };

  const waitUntil = Date.now() + waitMs;
  while (!canType()) {
    if (stopRequested) return end("stopped");
    if (Date.now() > waitUntil) return end("gave up");
    await sleep(100);
  }

  // keys before the race's go are dropped: retry until the first one lands
  const firstLandsBy = Date.now() + 5000;
  while (getCurrentInput() === "" && getActiveWordIndex() === 0) {
    if (stopRequested) return end("stopped");
    if (Date.now() > firstLandsBy) return end("gave up");
    const first = words.get(0)?.textWithCommit[0];
    if (first === undefined) return end("gave up");
    typeChar(first);
    await sleep(100);
  }

  current.status = "typing";
  // paced by elapsed time, not per timer: a hidden tab runs timers about once
  // a second, so each tick types the keys that fell due since the last
  const startedAt = Date.now();
  let typed = 1;
  while (current.wordsTyped < maxWords) {
    if (stopRequested) return end("stopped");
    const due = (Date.now() - startedAt) / msPerChar + 1;
    while (typed < due && current.wordsTyped < maxWords) {
      if (isTestFinished() || !TribeState.isRaceActive()) return end("done");
      const index = getActiveWordIndex();
      const next = words.get(index)?.textWithCommit[getCurrentInput().length];
      // the last word typed, not committed: done
      if (next === undefined) return end("done");
      typeChar(next);
      typed++;
      if (getActiveWordIndex() !== index) current.wordsTyped++;
    }
    await sleep(msPerChar * (0.85 + Math.random() * 0.3));
  }
  return end("done");
}

/** Stops a running `typeRace` before its next key. */
function stopRace(): void {
  stopRequested = true;
}

// lazy: the tribe module opens the socket on import
const tribe = async (): Promise<typeof import("../tribe/tribe")> =>
  import("../tribe/tribe");

export const tribeHandle = {
  state,
  typeRace,
  stopRace,
  /** Joins a room by code. The shared test room: navigate to `/tribe/dev`. */
  join: async (roomId: string): Promise<void> => {
    (await tribe()).joinRoom(roomId);
  },
  /** Joins a matchmaking queue by index, as its menu button. */
  joinMatchmaking: async (queue: number): Promise<void> => {
    (await tribe()).joinMatchmaking(queue);
  },
  /** Toggles ready in a custom room's lobby, as the ready button. */
  ready: async (): Promise<void> => {
    (await tribe()).readyUp();
  },
  /**
   * Simulates this tab's ping to the tribe server: messages each way wait
   * half of `ms`, give or take half the `jitter`. Per tab, kept across
   * reloads; 0 turns it off.
   */
  setPing: (ms: number, jitter = 0): void => setSimulatedPing(ms, jitter),
  getPing: getSimulatedPing,
  /** Leaves the room. */
  leave: async (): Promise<void> => {
    (await tribe()).leaveRoom();
  },
};
