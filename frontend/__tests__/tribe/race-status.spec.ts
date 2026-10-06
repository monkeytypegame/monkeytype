import { describe, it, expect } from "vitest";
import {
  getProgressPercent,
  getResultOtherText,
  hasFailedResult,
  hasGoodResult,
} from "../../src/ts/tribe/race-status";
import { Result, RoomConfig, User } from "../../src/ts/tribe/types";

const config = (overrides: Partial<RoomConfig> = {}): RoomConfig =>
  ({
    mode: "words",
    words: 10,
    time: 30,
    customText: { limit: { mode: "word", value: 10 } },
    ...overrides,
  }) as RoomConfig;

const result = (resolve: Result["resolve"]): Result =>
  ({ resolve, testDuration: 12.4 }) as Result;

const user = (overrides: Partial<User> = {}): User => ({
  id: "a",
  name: "a",
  ...overrides,
});

describe("race-status", () => {
  it("hasGoodResult", () => {
    expect(hasGoodResult(user())).toBe(false);
    expect(
      hasGoodResult(
        user({
          isFinished: true,
          result: result({ login: false, bailedOut: false }),
        }),
      ),
    ).toBe(true);
    expect(
      hasGoodResult(
        user({
          isFinished: true,
          result: result({
            login: false,
            bailedOut: false,
            valid: false,
            invalidReason: "afk",
          }),
        }),
      ),
    ).toBe(false);
  });

  it("hasFailedResult", () => {
    expect(hasFailedResult(user({ isFinished: true }))).toBe(true);
    expect(
      hasFailedResult(
        user({
          isFinished: true,
          result: result({
            login: false,
            bailedOut: false,
            failed: true,
            failedReason: "min wpm",
          }),
        }),
      ),
    ).toBe(true);
    expect(hasFailedResult(user({ isFinished: false }))).toBe(false);
  });

  it("getProgressPercent", () => {
    const progress = {
      wpm: 50,
      raw: 50,
      acc: 100,
      progress: 40,
      wpmProgress: 70,
      wordIndex: 4,
      letterIndex: 0,
      afk: false,
    };
    expect(getProgressPercent(user({ progress }), config())).toBe(40);
    expect(
      getProgressPercent(user({ progress }), config({ mode: "time" })),
    ).toBe(70);
    expect(
      getProgressPercent(
        user({
          progress,
          isFinished: true,
          result: result({ login: false, bailedOut: false }),
        }),
        config(),
      ),
    ).toBe(100);
  });

  it("getResultOtherText", () => {
    expect(getResultOtherText(user(), config())).toBe("missing result data");
    expect(
      getResultOtherText(
        user({
          result: result({
            login: false,
            bailedOut: false,
            valid: false,
            invalidReason: "afk",
          }),
        }),
        config(),
      ),
    ).toBe("invalid(afk)");
    expect(
      getResultOtherText(
        user({ result: result({ login: false, bailedOut: false }) }),
        config({ mode: "time", time: 0 }),
      ),
    ).toBe("12s");
  });
});
