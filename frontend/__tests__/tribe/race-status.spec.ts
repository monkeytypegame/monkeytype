import { describe, it, expect } from "vitest";
import {
  getProgressPercent,
  getResultOtherText,
  hasFailedResult,
  hasGoodResult,
  isResultOutOfRunning,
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
  key: "0",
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

describe("isResultOutOfRunning", () => {
  const finished = (id: string, resolve: Result["resolve"]): User => ({
    id,
    key: id,
    name: id,
    isFinished: true,
    result: result(resolve),
  });
  const passed = finished("p", { login: false, bailedOut: false });
  const failed = finished("f", {
    login: false,
    bailedOut: false,
    failed: true,
    failedReason: "difficulty",
  });
  const invalid = finished("i", {
    login: false,
    bailedOut: false,
    valid: false,
    invalidReason: "afk",
  });

  it("keeps failed results in the running when nobody passed", () => {
    expect(isResultOutOfRunning(failed, [failed, invalid])).toBe(false);
  });

  it("takes failed results out once someone passed", () => {
    expect(isResultOutOfRunning(failed, [failed, passed])).toBe(true);
  });

  it("always takes invalid results out, never passes", () => {
    expect(isResultOutOfRunning(invalid, [invalid])).toBe(true);
    expect(isResultOutOfRunning(passed, [passed, failed])).toBe(false);
  });

  it("keeps racers still typing in the running", () => {
    const typing = { id: "t", name: "t", isFinished: false } as User;
    expect(isResultOutOfRunning(typing, [typing, passed])).toBe(false);
  });
});
