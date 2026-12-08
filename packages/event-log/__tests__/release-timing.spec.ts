import { describe, expect, it } from "vitest";
import type { EventLog } from "@monkeytype/schemas/event-log";
import {
  binValues,
  getKeyEventIntervals,
  getReleaseBalance,
  getReleaseOffsets,
} from "../src/release-timing";

type TestEvent = EventLog["events"][number];

const key = (
  type: "keydown" | "keyup",
  testMs: number,
  code: "KeyA" | "KeyB",
): TestEvent => ({ type, testMs, data: { code } });

function log(events: TestEvent[]): EventLog {
  return {
    version: 1,
    context: {
      targetWords: [],
      mode: "time",
      mode2: "15",
      customTextLimitMode: "word",
      customTextLimitValue: 0,
      isFunboxWithNospacePropertyActive: false,
      bailedOut: false,
      hasKorean: false,
    },
    events,
  };
}

describe("getReleaseOffsets", () => {
  it("is the gap to the next key minus the hold", () => {
    // released 2 ms before the next press, then 10 ms after it
    expect(getReleaseOffsets([50, 40], [48, 50])).toEqual([2, -10]);
  });

  it("skips keys never released and the last key", () => {
    expect(getReleaseOffsets([50, 40], [0, 30, 70])).toEqual([10]);
  });

  it("rounds float noise", () => {
    expect(getReleaseOffsets([40.63], [39.63])).toEqual([1]);
  });
});

describe("getReleaseBalance", () => {
  it("splits the window around the next press, 0 on neither side", () => {
    expect(getReleaseBalance([4, 0.5, 0, -4, -4.01, 20])).toEqual({
      before: 2 / 6,
      after: 1 / 6,
    });
  });

  it("is null without offsets", () => {
    expect(getReleaseBalance([])).toBeNull();
  });
});

describe("getKeyEventIntervals", () => {
  it("times neighbouring presses and releases, whatever the keys", () => {
    const intervals = getKeyEventIntervals(
      log([
        key("keydown", 0, "KeyA"),
        key("keydown", 30, "KeyB"), // press → press: not counted
        key("keyup", 35, "KeyA"),
        key("keyup", 70, "KeyB"), // release → release: not counted
        key("keydown", 72, "KeyA"),
        key("keyup", 150, "KeyA"),
      ]),
    );
    expect(intervals).toEqual({
      pressToRelease: [5, 78],
      releaseToPress: [2],
    });
  });

  it("ignores other events between key events", () => {
    const intervals = getKeyEventIntervals(
      log([
        key("keydown", 0, "KeyA"),
        { type: "timer", testMs: 1, data: { event: "step", timer: 1 } },
        key("keyup", 3, "KeyA"),
      ]),
    );
    expect(intervals.pressToRelease).toEqual([3]);
  });
});

describe("binValues", () => {
  it("counts [start, start + step) and drops values outside", () => {
    expect(binValues([-1, -0.5, 0, 0.49, 0.5, 1, 7], -1, 1, 0.5)).toEqual({
      starts: [-1, -0.5, 0, 0.5],
      counts: [1, 1, 2, 1],
    });
  });

  it("puts a value on a bin edge in that bin despite float steps", () => {
    expect(binValues([0.3], 0, 0.6, 0.1).counts).toEqual([0, 0, 0, 1, 0, 0]);
  });
});
