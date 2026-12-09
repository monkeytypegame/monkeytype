import { getCurrentInput } from "../test/engine/events/data";
import { getActiveWordIndex, isTestActive } from "../test/engine/state";
import { isRaceActive } from "../states/tribe";
import TribeSocket from "./tribe-socket";
import { getRaceTime } from "./tribe-positions";
import type { RaceTiming, UserProgressOut } from "./types";

let timers: ReturnType<typeof setInterval>[] = [];
let lastSent: [number, number] | undefined;

/** Sends the local position when it changed, unless already sent. */
function sendPosition(): void {
  const ms = getRaceTime();
  if (ms === undefined) return;
  const wordIndex = getActiveWordIndex();
  const letterIndex = getCurrentInput().length;
  if (lastSent?.[0] === wordIndex && lastSent[1] === letterIndex) return;
  lastSent = [wordIndex, letterIndex];
  TribeSocket.out.room.positionUpdate([wordIndex, letterIndex, Math.round(ms)]);
}

/**
 * While racing, sends the position when it changes (at most every
 * updateRate) and the stats every statsRate. Stops once the race is over.
 */
export function startSending(
  timing: RaceTiming,
  buildStats: () => UserProgressOut | undefined,
): void {
  stopSending();
  const tick = (send: () => void) => (): void => {
    if (!isRaceActive()) {
      stopSending();
      return;
    }
    if (isTestActive()) send();
  };
  timers = [
    setInterval(tick(sendPosition), timing.updateRate),
    setInterval(
      tick(() => {
        const stats = buildStats();
        if (stats !== undefined) TribeSocket.out.room.progressUpdate(stats);
      }),
      timing.statsRate,
    ),
  ];
}

export function stopSending(): void {
  for (const timer of timers) clearInterval(timer);
  timers = [];
  lastSent = undefined;
}

/** The finished test's last position: spectators snap carets to it. */
export function sendFinalPosition(): void {
  if (timers.length === 0) return;
  sendPosition();
}
