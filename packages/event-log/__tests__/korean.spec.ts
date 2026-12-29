import { describe, expect, it } from "vitest";

import type { EventLog, TestEventNoMs } from "@monkeytype/schemas/event-log";

import {
  getAccuracy,
  getChars,
  getKeypressSpacing,
  getLastKeypressToEndMs,
  getResultStats,
  getStartToFirstKeypressMs,
  getTestDurationMs,
} from "../src/stats";

type KoreanLogOptions = {
  /** Jamo keydowns reach the page (Firefox) vs only space does (Chromium IME). */
  jamoKeydowns: boolean;
  /** Number of leading syllables committed wrong. */
  mistakes?: number;
};

/**
 * A perfect Korean quote test ("안녕 하세요") as an IME produces it: one
 * composition per syllable, one insertText input per committed syllable.
 * With `jamoKeydowns: false` no keydown is logged for composing keys - only
 * the space between words does (#8224/#7484, Chromium + Wayland/fcitx).
 */
function koreanLog({ jamoKeydowns, mistakes = 0 }: KoreanLogOptions): EventLog {
  const words = ["안녕", "하세요"];
  const events: TestEventNoMs[] = [
    { type: "timer", testMs: 0, data: { event: "start", timer: 0, date: 0 } },
  ];
  let t = 100;
  let mistakesLeft = mistakes;

  words.forEach((word, wordIndex) => {
    let committed = "";
    [...word].forEach((syllable, charIndex) => {
      events.push({
        type: "composition",
        testMs: t,
        data: { event: "start", wordIndex },
      });
      t += 300;
      if (jamoKeydowns) {
        events.push({ type: "keydown", testMs: t, data: { code: "KeyA" } });
        events.push({ type: "keyup", testMs: t + 80, data: { code: "KeyA" } });
      }
      events.push({
        type: "composition",
        testMs: t + 100,
        data: { event: "update", data: syllable, wordIndex },
      });
      const wrong = mistakesLeft > 0;
      if (wrong) mistakesLeft--;
      const data = wrong ? "틀" : syllable;
      committed += data;
      events.push({
        type: "input",
        testMs: t + 200,
        data: {
          inputType: "insertText",
          data,
          correct: !wrong,
          charIndex,
          wordIndex,
          inputValue: committed,
          isCompositionEnding: true,
        },
      });
      events.push({
        type: "composition",
        testMs: t + 200,
        data: { event: "end", data: syllable, wordIndex },
      });
      t += 400;
    });

    if (wordIndex < words.length - 1) {
      events.push({ type: "keydown", testMs: t, data: { code: "Space" } });
      events.push({ type: "keyup", testMs: t + 80, data: { code: "Space" } });
      events.push({
        type: "input",
        testMs: t + 100,
        data: {
          inputType: "insertText",
          data: " ",
          correct: true,
          charIndex: committed.length,
          wordIndex,
          inputValue: `${committed} `,
          commitsWord: true,
        },
      });
      t += 300;
    }
  });

  events.push({
    type: "timer",
    testMs: t + 500,
    data: { event: "end", timer: 0, date: t + 500 },
  });
  events.sort((a, b) => a.testMs - b.testMs);

  return {
    version: 1,
    context: {
      targetWords: words.map((w, i) => (i < words.length - 1 ? `${w} ` : w)),

      mode: "quote",
      mode2: "18",
      bailedOut: false,
      hasKorean: true,
    },
    events,
  };
}

// 안녕(3+3 jamo) + space + 하세요(2+2+2 jamo) = 13
const jamoTotal = 13;

describe("korean stats", () => {
  it("counts chars disassembled to jamo", () => {
    const chars = getChars(koreanLog({ jamoKeydowns: true }));
    expect(chars).toEqual({
      allCorrect: jamoTotal,
      correctWord: jamoTotal,
      incorrect: 0,
      extra: 0,
      missed: 0,
    });
  });

  it("result stats agree with each other for a perfect test", () => {
    const stats = getResultStats(koreanLog({ jamoKeydowns: true }));
    expect(stats.acc).toBe(100);
    expect(stats.charStats).toEqual([jamoTotal, 0, 0, 0]);
    expect(stats.charTotal).toBe(jamoTotal);
    expect(stats.wpm).toBe(stats.rawWpm);
    expect(stats.keyConsistency).toBeGreaterThan(0);
  });

  it("counts accuracy from committed syllables", () => {
    const log = koreanLog({ jamoKeydowns: false });
    expect(getAccuracy(log)).toEqual({
      correct: 6,
      incorrect: 0,
      percentage: 100,
    });
  });

  it("falls back to input times when the IME swallows composing keydowns", () => {
    const log = koreanLog({ jamoKeydowns: false });

    const inputTimes = log.events
      .filter((e) => e.type === "input" && e.data.inputType === "insertText")
      .map((e) => e.testMs);
    expect(inputTimes.length).toBeGreaterThan(1);

    // only the space keydown reached the log, after the first syllable:
    // start/last/spacing must come from the committed inputs instead
    expect(getStartToFirstKeypressMs(log)).toBe(inputTimes[0]);
    expect(getLastKeypressToEndMs(log)).toBe(
      getTestDurationMs(log) - (inputTimes.at(-1) as number),
    );
    expect(getKeypressSpacing(log)).toHaveLength(inputTimes.length - 1);

    const spacingSum = getKeypressSpacing(log).reduce((a, b) => a + b, 0);
    const total =
      getStartToFirstKeypressMs(log) + spacingSum + getLastKeypressToEndMs(log);
    expect(Math.abs(getTestDurationMs(log) - total)).toBeLessThan(100);
  });

  it("keeps keydown timings when composing keydowns are delivered", () => {
    const log = koreanLog({ jamoKeydowns: true });
    const firstKeydown = log.events.find((e) => e.type === "keydown");
    expect(firstKeydown).toBeDefined();
    expect(getStartToFirstKeypressMs(log)).toBe(firstKeydown?.testMs);
  });

  it("flags a wrongly committed syllable in accuracy and chars", () => {
    const log = koreanLog({ jamoKeydowns: false, mistakes: 1 });
    expect(getAccuracy(log).percentage).toBeCloseTo(83.33, 1);

    const chars = getChars(log);
    expect(chars.correctWord).toBe(6);
    expect(chars.incorrect).toBeGreaterThan(0);
  });
});
