import { describe, expect, it } from "vitest";
import { getMinutesPerHour } from "../src/lib/timeline";

const HOUR = 60 * 60 * 1000;

describe("getMinutesPerHour", () => {
  it("adds up every hour and includes the ones without typing", () => {
    expect(
      getMinutesPerHour([
        { timestamp: 3 * HOUR + 5, testDuration: 60 },
        { timestamp: HOUR + 5, testDuration: 30 },
        { timestamp: HOUR + 9, testDuration: 60 },
      ]),
    ).toEqual([
      { x: HOUR, y: 1.5 },
      { x: 2 * HOUR, y: 0 },
      { x: 3 * HOUR, y: 1 },
    ]);
  });

  it("leaves out what is too old", () => {
    const results = [{ timestamp: HOUR, testDuration: 60 }];
    expect(getMinutesPerHour(results, 2 * HOUR)).toEqual([]);
  });
});
