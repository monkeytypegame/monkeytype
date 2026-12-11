import { describe, expect, it } from "vitest";
import type { EventLog } from "@monkeytype/schemas/event-log";
import * as LocalResults from "../../../src/ts/test/engine/local-results";
import * as LetterStats from "../../../src/ts/test/engine/letter-stats";
import * as Achievements from "../../../src/ts/test/engine/achievements";
import * as MissedMode from "../../../src/ts/test/engine/missed-mode";

const DAY = 24 * 3600 * 1000;

function result(
  over: Partial<LocalResults.LocalResult> = {},
): LocalResults.LocalResult {
  return {
    timestamp: Date.now(),
    mode: "time",
    mode2: "30",
    language: "english",
    punctuation: false,
    numbers: false,
    difficulty: "normal",
    wpm: 50,
    rawWpm: 55,
    acc: 95,
    consistency: 70,
    testDuration: 30,
    charStats: [100, 5, 0, 0],
    missedMode: false,
    ...over,
  };
}

describe("local results", () => {
  it("counts a streak that ended yesterday but not one with a gap", () => {
    const now = new Date(2026, 11, 11, 12).getTime();
    const days = [1, 2, 3].map((d) => result({ timestamp: now - d * DAY }));
    expect(LocalResults.currentStreak(days, now)).toBe(3);
    expect(
      LocalResults.currentStreak([...days, result({ timestamp: now })], now),
    ).toBe(4);
    expect(
      LocalResults.currentStreak([result({ timestamp: now - 2 * DAY })], now),
    ).toBe(0);
  });

  it("finds the longest run of days", () => {
    const base = new Date(2026, 0, 1, 12).getTime();
    const list = [0, 1, 2, 5, 6].map((d) =>
      result({ timestamp: base + d * DAY }),
    );
    expect(LocalResults.longestStreak(list)).toBe(3);
  });

  it("keeps the best wpm per test type and skips practice", () => {
    const pbs = LocalResults.personalBests([
      result({ wpm: 60 }),
      result({ wpm: 70 }),
      result({ mode: "words", mode2: "25", wpm: 80 }),
      result({ mode: "custom", wpm: 200, missedMode: true }),
    ]);
    expect(pbs.get("time 30")?.wpm).toBe(70);
    expect(pbs.get("words 25")?.wpm).toBe(80);
    expect(pbs.size).toBe(2);
  });

  it("groups stats", () => {
    const [g] = LocalResults.groupStats(
      [result({ wpm: 40 }), result({ wpm: 60 })],
      (r) => r.language,
    );
    expect(g).toMatchObject({
      key: "english",
      count: 2,
      avgWpm: 50,
      bestWpm: 60,
      seconds: 60,
    });
  });
});

describe("letter stats", () => {
  const input = (
    wordIndex: number,
    charIndex: number,
    correct: boolean,
  ): unknown => ({
    type: "input",
    data: {
      inputType: "insertText",
      wordIndex,
      charIndex,
      correct,
      data: "x",
      inputValue: "",
    },
  });

  it("counts every press, including fixed typos", () => {
    const log = {
      context: { targetWords: ["the ", "cat "] },
      events: [
        input(0, 0, true),
        input(0, 1, false),
        input(0, 1, true),
        input(0, 2, true),
        input(0, 3, true), // the space: not a letter
        input(1, 0, false),
      ],
    } as unknown as EventLog;
    expect(LetterStats.fromEventLog(log)).toEqual({
      t: [1, 0],
      h: [2, 1],
      e: [1, 0],
      c: [1, 1],
    });
  });

  it("ranks weak letters by error rate with enough presses", () => {
    const weak = LetterStats.weakLetters(
      { a: [100, 1], b: [100, 20], c: [5, 5], d: [50, 5] },
      2,
    );
    expect(weak).toEqual(["b", "d"]);
  });

  it("picks words heavy in the weak letters", () => {
    expect(
      LetterStats.wordsForLetters(
        ["zebra", "pizza", "cat", "zoo", "pizza"],
        ["z"],
        2,
      ),
    ).toEqual(["pizza", "zebra"]);
  });
});

describe("achievements", () => {
  it("unlocks once and reports only new ones", () => {
    const first = Achievements.check([result({ wpm: 61 })]).map((a) => a.id);
    expect(first).toEqual(
      expect.arrayContaining(["first-test", "wpm-40", "wpm-60"]),
    );
    expect(first).not.toContain("wpm-80");
    expect(Achievements.check([result({ wpm: 61 })])).toEqual([]);
  });
});

describe("missed mode", () => {
  it("draws from the most-missed words first", () => {
    expect(MissedMode.pool({ a: 1, b: 5, c: 3 })).toEqual(["b", "c", "a"]);
  });
});
