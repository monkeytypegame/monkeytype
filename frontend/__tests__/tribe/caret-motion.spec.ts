import { describe, expect, it } from "vitest";

import {
  caretTarget,
  fromLinear,
  type PositionSample,
  toLinear,
  waitsForPlayer,
} from "../../src/ts/tribe/caret-motion";

// words "abc defg hi"
const lengths = [3, 4, 2];
const wordLength = (index: number): number | undefined => lengths[index];

function sample(
  wordIndex: number,
  letterIndex: number,
  ms: number,
): PositionSample {
  return { wordIndex, letterIndex, ms };
}

function target(
  samples: PositionSample[],
  renderTime: number,
  maxPredictMs = 0,
): ReturnType<typeof caretTarget> {
  return caretTarget({ samples, renderTime, now: 0, maxPredictMs, wordLength });
}

describe("toLinear / fromLinear", () => {
  it("counts a space as one step", () => {
    expect(toLinear(0, { wordIndex: 0, letterIndex: 3 }, wordLength)).toBe(3);
    expect(toLinear(0, { wordIndex: 1, letterIndex: 0 }, wordLength)).toBe(4);
    expect(toLinear(0, { wordIndex: 2, letterIndex: 1 }, wordLength)).toBe(10);
  });

  it("counts extra letters as the word's end", () => {
    expect(toLinear(0, { wordIndex: 0, letterIndex: 5 }, wordLength)).toBe(3);
  });

  it("round trips", () => {
    for (let steps = 0; steps <= 11; steps++) {
      expect(toLinear(0, fromLinear(0, steps, wordLength), wordLength)).toBe(
        steps,
      );
    }
  });
});

describe("caretTarget", () => {
  it("is undefined without samples", () => {
    expect(target([], 100)).toBeUndefined();
  });

  it("waits at the first sample before it", () => {
    expect(target([sample(0, 2, 100)], 50)).toEqual({
      wordIndex: 0,
      letterIndex: 2,
      stepEnd: 0,
    });
  });

  it("steps letter by letter between samples, reaching each on time", () => {
    // 3 letters in 75ms: one every 25ms
    const samples = [sample(0, 0, 100), sample(0, 3, 175)];
    expect(target(samples, 110)).toEqual({
      wordIndex: 0,
      letterIndex: 1,
      stepEnd: 15,
    });
    expect(target(samples, 150)).toEqual({
      wordIndex: 0,
      letterIndex: 2,
      stepEnd: 0,
    });
  });

  it("crosses into the next word", () => {
    // 0:2 -> 1:1 is 3 steps (letter, space, letter) over 30ms
    const samples = [sample(0, 2, 100), sample(1, 1, 130)];
    expect(target(samples, 115)).toMatchObject({
      wordIndex: 1,
      letterIndex: 0,
    });
  });

  it("keeps extra letters at a sample", () => {
    const samples = [sample(0, 5, 100), sample(1, 0, 200)];
    expect(target(samples, 100)).toMatchObject({
      wordIndex: 0,
      letterIndex: 5,
    });
  });

  it("goes back only at the next sample", () => {
    const samples = [sample(1, 3, 100), sample(1, 1, 200)];
    expect(target(samples, 150)).toMatchObject({
      wordIndex: 1,
      letterIndex: 3,
    });
    expect(target(samples, 200)).toMatchObject({
      wordIndex: 1,
      letterIndex: 1,
    });
  });

  it("waits at the last sample without prediction", () => {
    const samples = [sample(1, 0, 0), sample(1, 2, 100)];
    expect(target(samples, 150)).toEqual({
      wordIndex: 1,
      letterIndex: 2,
      stepEnd: 0,
    });
  });

  it("predicts at the recent speed, for at most maxPredictMs", () => {
    // one letter per 50ms
    const samples = [sample(1, 0, 0), sample(1, 1, 50)];
    expect(target(samples, 60, 100)).toEqual({
      wordIndex: 1,
      letterIndex: 2,
      stepEnd: 40,
    });
    // capped 100ms past the last sample: 2 letters ahead, then waits
    expect(target(samples, 500, 100)).toEqual({
      wordIndex: 1,
      letterIndex: 3,
      stepEnd: 0,
    });
  });

  it("predicts no further than the word's end", () => {
    const samples = [sample(1, 2, 0), sample(1, 3, 10)];
    expect(target(samples, 200, 1000)).toMatchObject({
      wordIndex: 1,
      letterIndex: 4,
    });
  });
});

describe("waitsForPlayer", () => {
  const shown = { wordIndex: 1, letterIndex: 3 };
  const behind = { wordIndex: 1, letterIndex: 2 };

  it("doesn't wait when the target isn't behind the caret", () => {
    expect(
      waitsForPlayer({ wordIndex: 1, letterIndex: 4 }, shown, [
        sample(1, 1, 0),
        sample(1, 2, 50),
      ]),
    ).toBe(false);
    expect(waitsForPlayer(behind, undefined, [])).toBe(false);
  });

  it("waits after a wrong guess: the player still moves forward", () => {
    expect(
      waitsForPlayer(behind, shown, [sample(1, 1, 0), sample(1, 2, 50)]),
    ).toBe(true);
    expect(
      waitsForPlayer(behind, shown, [sample(1, 2, 0), sample(1, 2, 50)]),
    ).toBe(true);
  });

  it("goes back on a backspace, even within the word", () => {
    expect(
      waitsForPlayer(behind, shown, [sample(1, 3, 0), sample(1, 2, 50)]),
    ).toBe(false);
  });
});
