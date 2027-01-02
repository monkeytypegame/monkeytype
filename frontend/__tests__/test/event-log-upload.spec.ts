import { describe, expect, it } from "vitest";
import type { CompletedEvent } from "@monkeytype/schemas/results";
import { mayNeedEventLog } from "../../src/ts/test/event-log-upload";

const config = {
  enabled: true,
  required: false,
  minWpm: 130,
  keys: ["time60", "words50"],
};

function result(overrides: Partial<CompletedEvent> = {}): CompletedEvent {
  return {
    mode: "time",
    mode2: "60",
    language: "english",
    wpm: 150,
    acc: 98,
    testDuration: 60,
    stopOnLetter: false,
    bailedOut: false,
    funbox: [],
    ...overrides,
  } as CompletedEvent;
}

describe("mayNeedEventLog", () => {
  it("needs it for the bot check, with or without a configuration", () => {
    const fast = result({ mode2: "15", testDuration: 15 });
    expect(mayNeedEventLog(fast, config)).toBe(true);
    expect(mayNeedEventLog(fast, undefined)).toBe(true);
  });

  it("needs it for results that may be saved with their event log", () => {
    const words = result({ mode: "words", mode2: "50" });
    expect(mayNeedEventLog(words, config)).toBe(true);
    expect(mayNeedEventLog(words, { ...config, enabled: false })).toBe(false);
    expect(mayNeedEventLog(words, undefined)).toBe(false);
  });

  it("doesn't need it for slow or long tests", () => {
    expect(mayNeedEventLog(result({ wpm: 100 }), config)).toBe(false);
    expect(
      mayNeedEventLog(result({ mode2: "900", testDuration: 900 }), config),
    ).toBe(false);
  });
});
