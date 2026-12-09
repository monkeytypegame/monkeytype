import { createSignal } from "solid-js";

import { createTrigger } from "../hooks/createTrigger";
import { getRaceParticipants, getRoom } from "../states/tribe";
import { getDisableTribeClientsidePrediction } from "../states/tribe-prediction";
import {
  type CaretTarget,
  caretTarget,
  isBefore,
  type LetterPosition,
  type PositionSample,
  type WordLength,
} from "./caret-motion";
import { serverNow } from "./tribe-clock";
import type { PlayerPosition, RaceTiming } from "./types";

/** samples older than this (behind a player's newest) are dropped */
const KEEP_MS = 2000;

const [getRaceTiming, setRaceTiming] = createSignal<RaceTiming | undefined>(
  undefined,
);

/** The current race's shared clock and update rates, set when it starts. */
export { getRaceTiming };

/** each remote player's recent positions, sorted by ms */
const samples = new Map<string, PositionSample[]>();
/** where each caret was last drawn */
const shown = new Map<string, LetterPosition>();
const [trackPositions, positionsChanged] = createTrigger();

export function startRace(timing: RaceTiming): void {
  clearPositions();
  setRaceTiming(timing);
}

export function clearPositions(): void {
  samples.clear();
  shown.clear();
  setRaceTiming(undefined);
  positionsChanged();
}

/** race ms now, server clock */
export function getRaceTime(): number | undefined {
  const timing = getRaceTiming();
  if (timing === undefined) return undefined;
  return serverNow() - timing.startedAt;
}

export function addPositions(positions: PlayerPosition[]): void {
  for (const [userId, wordIndex, letterIndex, ms] of positions) {
    let list = samples.get(userId);
    if (list === undefined) {
      list = [];
      samples.set(userId, list);
    }
    const sample = { wordIndex, letterIndex, ms };
    const at = list.findLastIndex((other) => other.ms <= ms);
    list.splice(at + 1, 0, sample);
    const newest = list[list.length - 1]?.ms ?? ms;
    while (list.length > 2 && (list[0]?.ms ?? newest) < newest - KEEP_MS) {
      list.shift();
    }
  }
  positionsChanged();
}

function latestPosition(userId: string): PositionSample | undefined {
  const list = samples.get(userId);
  return list?.[list.length - 1];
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
    const position = latestPosition(participant.id);
    if (position === undefined) continue;
    if (leader === undefined || isBefore(leader, position)) leader = position;
  }
  return leader?.wordIndex;
}

/**
 * Where a remote player's caret is drawn now (call it every frame): the
 * same race moment for every player, renderOffsetMs in the past, predicted
 * ahead of their last position unless disabled. A predicted caret that
 * overshot waits for the player instead of going back, unless they went
 * back more than a word. Finished players snap to their last position.
 */
export function getTribeCaretTarget(
  userId: string,
  wordLength: WordLength,
  now: number,
): CaretTarget | undefined {
  const timing = getRaceTiming();
  const list = samples.get(userId);
  if (timing === undefined || list === undefined) return undefined;

  if (getRoom()?.users[userId]?.isFinished === true) {
    const last = list[list.length - 1];
    if (last === undefined) return undefined;
    shown.set(userId, last);
    return {
      wordIndex: last.wordIndex,
      letterIndex: last.letterIndex,
      stepEnd: now,
    };
  }

  const predict = !getDisableTribeClientsidePrediction();
  const target = caretTarget({
    samples: list,
    renderTime: serverNow() - timing.startedAt - timing.renderOffsetMs,
    now,
    maxPredictMs: predict ? timing.updateRate * 1.5 : 0,
    wordLength,
  });
  if (target === undefined) return undefined;

  const previous = shown.get(userId);
  if (
    predict &&
    previous !== undefined &&
    isBefore(target, previous) &&
    target.wordIndex >= previous.wordIndex - 1
  ) {
    return { ...previous, stepEnd: now };
  }
  shown.set(userId, {
    wordIndex: target.wordIndex,
    letterIndex: target.letterIndex,
  });
  return target;
}
