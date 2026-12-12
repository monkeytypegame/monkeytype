import { createSignal } from "solid-js";

import { createTrigger } from "../hooks/createTrigger";
import { getRaceParticipants, getRoom } from "../states/tribe";
import { serverNow } from "./tribe-clock";
import type { PlayerPosition, RaceTiming } from "./types";

export type LetterPosition = { wordIndex: number; letterIndex: number };

/** a is before b */
function isBefore(a: LetterPosition, b: LetterPosition): boolean {
  return (
    a.wordIndex < b.wordIndex ||
    (a.wordIndex === b.wordIndex && a.letterIndex < b.letterIndex)
  );
}

const [getRaceTiming, setRaceTiming] = createSignal<RaceTiming | undefined>(
  undefined,
);

/** The current race's shared clock and update rates, set when it starts. */
export { getRaceTiming };

/** each remote player's newest position, and its race ms */
const positions = new Map<string, LetterPosition & { ms: number }>();
const [trackPositions, positionsChanged] = createTrigger();

export function startRace(timing: RaceTiming): void {
  clearPositions();
  setRaceTiming(timing);
}

export function clearPositions(): void {
  positions.clear();
  setRaceTiming(undefined);
  positionsChanged();
}

/** race ms now, server clock */
export function getRaceTime(): number | undefined {
  const timing = getRaceTiming();
  if (timing === undefined) return undefined;
  return serverNow() - timing.startedAt;
}

export function addPositions(updates: PlayerPosition[]): void {
  for (const [userId, wordIndex, letterIndex, ms] of updates) {
    // a position older than the one kept is stale
    if ((positions.get(userId)?.ms ?? -Infinity) > ms) continue;
    positions.set(userId, { wordIndex, letterIndex, ms });
  }
  positionsChanged();
}

/**
 * The word the furthest race participant still typing is on: spectators
 * follow it. Undefined before anyone sent a position, or once all finished.
 */
export function getRaceLeaderWordIndex(): number | undefined {
  trackPositions();
  let leader: LetterPosition | undefined;
  for (const participant of getRaceParticipants()) {
    if (getRoom()?.users[participant.id]?.isFinished === true) continue;
    const position = positions.get(participant.id);
    if (position === undefined) continue;
    if (leader === undefined || isBefore(leader, position)) leader = position;
  }
  return leader?.wordIndex;
}

/**
 * A remote player's newest position: their caret glides there. Undefined
 * before they sent one, or outside a race.
 */
export function getTribeCaretPosition(
  userId: string,
): LetterPosition | undefined {
  trackPositions();
  if (getRaceTiming() === undefined) return undefined;
  const position = positions.get(userId);
  if (position === undefined) return undefined;
  return { wordIndex: position.wordIndex, letterIndex: position.letterIndex };
}
