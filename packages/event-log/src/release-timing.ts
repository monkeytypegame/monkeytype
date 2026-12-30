import type { EventLog } from "@monkeytype/schemas/event-log";
import { roundTo2 } from "@monkeytype/util/numbers";

/**
 * When each key was released relative to the next keypress, in ms: the gap
 * to the next key minus the hold. Positive is released before the next press,
 * negative is still held when it went down (rollover). Keys never released
 * and the last key (no next press) are skipped. durations[i] is the hold of
 * key i and spacings[i] the gap from key i to key i+1.
 *
 * A human's releases land anywhere, so this is smooth across 0. A bot that
 * schedules releases against presses piles up on one side and leaves the
 * other empty.
 */
export function getReleaseOffsets(
  spacings: number[],
  durations: number[],
): number[] {
  const offsets: number[] = [];
  for (let i = 0; i < Math.min(spacings.length, durations.length); i++) {
    const hold = durations[i] as number;
    if (hold <= 0) continue;
    offsets.push(roundTo2((spacings[i] as number) - hold));
  }
  return offsets;
}

export type ReleaseBalance = {
  /** share of keys released at most `windowMs` before the next press */
  before: number;
  /** share of keys released less than `windowMs` after the next press */
  after: number;
};

/**
 * The two sides of the next press: `before` counts (0, windowMs], `after`
 * counts [-windowMs, 0). An offset of exactly 0 is neither.
 */
export function getReleaseBalance(
  offsets: number[],
  windowMs = 4,
): ReleaseBalance | null {
  if (offsets.length === 0) return null;
  let before = 0;
  let after = 0;
  for (const offset of offsets) {
    if (offset > 0 && offset <= windowMs) before++;
    else if (offset < 0 && offset >= -windowMs) after++;
  }
  return { before: before / offsets.length, after: after / offsets.length };
}

export type KeyEventIntervals = {
  /** a keydown followed directly by a keyup (any keys) */
  pressToRelease: number[];
  /** a keyup followed directly by a keydown (any keys) */
  releaseToPress: number[];
};

/**
 * Time between each pair of neighbouring key events of different types,
 * whatever the keys. Near 0 a human has both kinds: releases land just after
 * presses as often as just before. A tool that keeps releases away from
 * presses leaves pressToRelease empty below a few ms.
 */
export function getKeyEventIntervals(eventLog: EventLog): KeyEventIntervals {
  const intervals: KeyEventIntervals = {
    pressToRelease: [],
    releaseToPress: [],
  };
  let previous: { type: "keydown" | "keyup"; testMs: number } | undefined;
  for (const event of eventLog.events) {
    if (event.type !== "keydown" && event.type !== "keyup") continue;
    if (previous !== undefined && previous.type !== event.type) {
      const interval = roundTo2(event.testMs - previous.testMs);
      if (previous.type === "keydown") intervals.pressToRelease.push(interval);
      else intervals.releaseToPress.push(interval);
    }
    previous = { type: event.type, testMs: event.testMs };
  }
  return intervals;
}

/**
 * Counts per bin of `stepMs` from `minMs` up to `maxMs`. A bin holds
 * [start, start + stepMs); values outside the range are dropped.
 */
export function binValues(
  values: number[],
  minMs: number,
  maxMs: number,
  stepMs: number,
): { starts: number[]; counts: number[] } {
  const binCount = Math.round((maxMs - minMs) / stepMs);
  const starts = Array.from({ length: binCount }, (_, i) =>
    roundTo2(minMs + i * stepMs),
  );
  const counts = new Array<number>(binCount).fill(0);
  for (const value of values) {
    if (value < minMs || value >= maxMs) continue;
    const index = Math.floor(roundTo2((value - minMs) / stepMs));
    if (index < binCount) counts[index] = (counts[index] as number) + 1;
  }
  return { starts, counts };
}
