/** A remote player's position at a moment of the race. */
export type PositionSample = {
  wordIndex: number;
  letterIndex: number;
  /** ms since the race started, server clock */
  ms: number;
};

export type LetterPosition = { wordIndex: number; letterIndex: number };

/** Where a caret heads, and when it gets there (it moves at a linear pace). */
export type CaretTarget = LetterPosition & {
  /** performance.now() time */
  stepEnd: number;
};

/** a word's length, undefined when it isn't known (not generated yet) */
export type WordLength = (wordIndex: number) => number | undefined;

/** prediction looks at the typing speed over this window */
const SPEED_WINDOW_MS = 1000;

/**
 * Letter steps from the start of word `base` to `position`, a space counting
 * as one. Extra letters past a word's end count as the word's end.
 */
export function toLinear(
  base: number,
  position: LetterPosition,
  wordLength: WordLength,
): number {
  let steps = 0;
  for (let word = base; word < position.wordIndex; word++) {
    steps += (wordLength(word) ?? 0) + 1;
  }
  const length = wordLength(position.wordIndex);
  return (
    steps +
    (length === undefined
      ? position.letterIndex
      : Math.min(position.letterIndex, length))
  );
}

/** The inverse of toLinear. */
export function fromLinear(
  base: number,
  steps: number,
  wordLength: WordLength,
): LetterPosition {
  let wordIndex = base;
  let rest = steps;
  for (;;) {
    const length = wordLength(wordIndex);
    if (length === undefined || rest <= length) {
      return { wordIndex, letterIndex: rest };
    }
    rest -= length + 1;
    wordIndex++;
  }
}

/** letter steps per ms over the window before samples[index], never negative */
function speedAt(
  samples: readonly PositionSample[],
  index: number,
  base: number,
  wordLength: WordLength,
): number {
  const last = samples[index];
  if (last === undefined) return 0;
  let first = last;
  for (let i = index - 1; i >= 0; i--) {
    const sample = samples[i];
    if (sample === undefined || sample.ms < last.ms - SPEED_WINDOW_MS) break;
    first = sample;
  }
  const elapsed = last.ms - first.ms;
  if (elapsed <= 0) return 0;
  const steps =
    toLinear(base, last, wordLength) - toLinear(base, first, wordLength);
  return Math.max(0, steps / elapsed);
}

function position(sample: PositionSample): LetterPosition {
  return { wordIndex: sample.wordIndex, letterIndex: sample.letterIndex };
}

/**
 * Where a remote player's caret is at `renderTime` (race ms), from their
 * position samples (sorted by ms): between two samples it moves letter by
 * letter at the pace between them; past the last one it keeps the player's
 * recent speed for at most `maxPredictMs`, never past the end of their word.
 * Undefined without samples.
 */
export function caretTarget(options: {
  samples: readonly PositionSample[];
  renderTime: number;
  /** performance.now() */
  now: number;
  /** 0 disables prediction */
  maxPredictMs: number;
  wordLength: WordLength;
}): CaretTarget | undefined {
  const { samples, renderTime, now, maxPredictMs, wordLength } = options;
  const first = samples[0];
  if (first === undefined) return undefined;

  const index = samples.findLastIndex((sample) => sample.ms <= renderTime);
  const from = samples[index];
  // before the first sample: wait there
  if (from === undefined) return { ...position(first), stepEnd: now };

  const base = Math.min(...samples.map((sample) => sample.wordIndex));
  const fromSteps = toLinear(base, from, wordLength);
  const to = samples[index + 1];
  const toSteps = to === undefined ? undefined : toLinear(base, to, wordLength);

  let steps: number;
  /** letter steps per ms */
  let pace: number;
  if (to !== undefined && toSteps !== undefined) {
    // going back (backspace) happens at the next sample
    pace = Math.max(0, (toSteps - fromSteps) / (to.ms - from.ms));
    steps = fromSteps + pace * (renderTime - from.ms);
  } else {
    const length = wordLength(from.wordIndex);
    const wordEnd =
      length === undefined
        ? fromSteps
        : toLinear(
            base,
            { wordIndex: from.wordIndex, letterIndex: length },
            wordLength,
          );
    const speed =
      maxPredictMs > 0 ? speedAt(samples, index, base, wordLength) : 0;
    const ahead = Math.min(renderTime - from.ms, maxPredictMs);
    steps = Math.min(fromSteps + speed * ahead, Math.max(fromSteps, wordEnd));
    const predicting =
      renderTime - from.ms < maxPredictMs && steps < wordEnd && speed > 0;
    pace = predicting ? speed : 0;
  }

  const epsilon = 1e-6;
  const targetSteps =
    pace > 0 ? Math.ceil(steps - epsilon) : Math.floor(steps + epsilon);
  const stepEnd = pace > 0 ? now + (targetSteps - steps) / pace : now;

  // the samples themselves are exact, extra letters included
  if (targetSteps === fromSteps) return { ...position(from), stepEnd };
  if (to !== undefined && targetSteps === toSteps) {
    return { ...position(to), stepEnd };
  }
  return { ...fromLinear(base, targetSteps, wordLength), stepEnd };
}

/**
 * A caret drawn ahead of its target overshot: it waits there while the
 * player still moves forward (they typed slower than predicted), but goes
 * back when their newest position is behind the one before (a backspace).
 */
export function waitsForPlayer(
  target: LetterPosition,
  shown: LetterPosition | undefined,
  samples: readonly PositionSample[],
): boolean {
  if (shown === undefined || !isBefore(target, shown)) return false;
  const newest = samples[samples.length - 1];
  const before = samples[samples.length - 2];
  return newest === undefined || before === undefined
    ? true
    : !isBefore(newest, before);
}

/** a is before b */
export function isBefore(a: LetterPosition, b: LetterPosition): boolean {
  return (
    a.wordIndex < b.wordIndex ||
    (a.wordIndex === b.wordIndex && a.letterIndex < b.letterIndex)
  );
}
