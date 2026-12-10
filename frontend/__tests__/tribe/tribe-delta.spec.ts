import { describe, expect, it } from "vitest";

import { getDeltaBarSteps } from "../../src/ts/tribe/tribe-delta";

const bar = (
  aheadPercent: number,
  behindPercent: number,
): { aheadPercent: number; behindPercent: number } => ({
  aheadPercent,
  behindPercent,
});

describe("getDeltaBarSteps", () => {
  it("moves within a side over the whole duration", () => {
    expect(getDeltaBarSteps(bar(20, 0), bar(40, 0), 500)).toEqual({
      ahead: { width: 40, duration: 500, delay: 0 },
      behind: { width: 0, duration: 500, delay: 0 },
    });
  });

  it("on a lead change, shrinks the old side first, then grows the new one", () => {
    expect(getDeltaBarSteps(bar(30, 0), bar(0, 50), 500)).toEqual({
      ahead: { width: 0, duration: 250, delay: 0 },
      behind: { width: 50, duration: 250, delay: 250 },
    });
    expect(getDeltaBarSteps(bar(0, 50), bar(30, 0), 1000)).toEqual({
      ahead: { width: 30, duration: 500, delay: 500 },
      behind: { width: 0, duration: 500, delay: 0 },
    });
  });

  it("grows from empty without waiting", () => {
    expect(getDeltaBarSteps(bar(0, 0), bar(0, 50), 500).behind).toEqual({
      width: 50,
      duration: 500,
      delay: 0,
    });
  });
});
