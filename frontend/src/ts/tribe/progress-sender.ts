import { getCurrentInput } from "../test/engine/events/data";
import { getActiveWordIndex, isTestActive } from "../test/engine/state";
import { getLiveCachedIncorrectInputs } from "../test/engine/events/live-cache";
import { isRaceActive } from "../states/tribe";
import TribeSocket from "./tribe-socket";
import { getRaceTime } from "./tribe-positions";
import type {
  PositionOut,
  RaceTiming,
  RaceTickOut,
  UserProgressOut,
} from "./types";

let timers: ReturnType<typeof setInterval>[] = [];
let lastSent: [number, number] | undefined;
// stats computed since the last tick, sent with the next one
let pendingStats: UserProgressOut | undefined;
// wrong inputs when the last tick was sent
let sentMistakes = 0;

/** Whether a mistake was made since the last send. */
function takeMistake(): boolean {
  const mistakes = getLiveCachedIncorrectInputs();
  const made = mistakes > sentMistakes;
  sentMistakes = mistakes;
  return made;
}

/** The local position when it changed since the last send. */
function takePosition(): PositionOut | undefined {
  const ms = getRaceTime();
  if (ms === undefined) return undefined;
  const wordIndex = getActiveWordIndex();
  const letterIndex = getCurrentInput().length;
  if (lastSent?.[0] === wordIndex && lastSent[1] === letterIndex) {
    return undefined;
  }
  lastSent = [wordIndex, letterIndex];
  return [wordIndex, letterIndex, Math.round(ms)];
}

/** Sends what changed since the last tick: the position, fresh stats. */
function sendTick(): void {
  const tick: RaceTickOut = {};
  const position = takePosition();
  if (position !== undefined) tick.p = position;
  if (pendingStats !== undefined) tick.s = pendingStats;
  pendingStats = undefined;
  if (takeMistake()) tick.e = true;
  if (tick.p === undefined && tick.s === undefined && tick.e === undefined) {
    return;
  }
  TribeSocket.out.room.raceTick(tick);
}

/**
 * While racing, sends a race tick every updateRate: the position when it
 * changed, the stats when computed since the last tick (every statsRate).
 * Stops once the race is over.
 */
export function startSending(
  timing: RaceTiming,
  buildStats: () => UserProgressOut | undefined,
): void {
  stopSending();
  const tick = (run: () => void) => (): void => {
    if (!isRaceActive()) {
      stopSending();
      return;
    }
    if (isTestActive()) run();
  };
  timers = [
    setInterval(tick(sendTick), timing.updateRate),
    setInterval(
      tick(() => {
        pendingStats = buildStats() ?? pendingStats;
      }),
      timing.statsRate,
    ),
  ];
}

export function stopSending(): void {
  for (const timer of timers) clearInterval(timer);
  timers = [];
  lastSent = undefined;
  pendingStats = undefined;
  sentMistakes = 0;
}

/** The finished test's last position: spectators snap carets to it. */
export function sendFinalPosition(): void {
  if (timers.length === 0) return;
  sendTick();
}
