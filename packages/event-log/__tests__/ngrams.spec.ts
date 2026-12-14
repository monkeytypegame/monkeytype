import { describe, expect, it } from "vitest";
import type { EventLog } from "@monkeytype/schemas/event-log";

type TestEvent = EventLog["events"][number];
import { getNgramTimings } from "../src/ngrams";

function insert(
  testMs: number,
  char: string,
  extra?: { correct?: boolean; automatic?: true },
): TestEvent {
  return {
    type: "input",
    testMs,
    data: {
      charIndex: 0,
      wordIndex: 0,
      inputValue: "",
      inputType: "insertText",
      data: char,
      correct: extra?.correct ?? true,
      ...(extra?.automatic && { automatic: true }),
    },
  };
}

function backspace(testMs: number): TestEvent {
  return {
    type: "input",
    testMs,
    data: {
      charIndex: 0,
      wordIndex: 0,
      inputValue: "",
      inputType: "deleteContentBackward",
    },
  };
}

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

describe("getNgramTimings", () => {
  it("times each bigram from its first to its last character", () => {
    const timings = getNgramTimings(
      log([insert(0, "t"), insert(100, "h"), insert(160, "e")]),
      2,
    );
    expect(timings).toEqual([
      { ngram: "he", count: 1, medianMs: 60, wpm: 200 },
      { ngram: "th", count: 1, medianMs: 100, wpm: 120 },
    ]);
  });

  it("times trigrams over two gaps", () => {
    const timings = getNgramTimings(
      log([insert(0, "t"), insert(100, "h"), insert(160, "e")]),
      3,
    );
    expect(timings).toEqual([
      { ngram: "the", count: 1, medianMs: 160, wpm: 150 },
    ]);
  });

  it("takes the median of repeats and sorts most frequent first", () => {
    const timings = getNgramTimings(
      log([
        insert(0, "a"),
        insert(100, "b"),
        insert(1000, " "),
        insert(1100, "a"),
        insert(1150, "b"),
        insert(2000, " "),
        insert(2100, "a"),
        insert(2400, "b"),
      ]),
      2,
    );
    expect(timings[0]).toEqual({
      ngram: "ab",
      count: 3,
      medianMs: 100,
      wpm: 120,
    });
    expect(timings.map((t) => t.ngram)).toEqual(["ab", " a", "b "]);
  });

  it.each<[string, TestEvent]>([
    ["a backspace", backspace(50)],
    ["a wrong insert", insert(50, "x", { correct: false })],
    ["an automatic insert", insert(50, "\t", { automatic: true })],
    ["a multi character insert", insert(50, "かな")],
  ])("breaks the run at %s", (_name, breaker) => {
    const timings = getNgramTimings(
      log([insert(0, "a"), breaker, insert(100, "b"), insert(150, "c")]),
      2,
    );
    expect(timings.map((t) => t.ngram)).toEqual(["bc"]);
  });

  it("rejects n below 2", () => {
    expect(() => getNgramTimings(log([]), 1)).toThrow();
  });
});
