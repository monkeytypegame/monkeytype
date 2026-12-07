import { describe, expect, it } from "vitest";
import { qualifiesForSavedEventLog } from "../src/saved-event-log";

const config = { enabled: true, minWpm: 130, keys: ["time60"] };
const result: Parameters<typeof qualifiesForSavedEventLog>[0] = {
  mode: "time",
  mode2: "60",
  language: "english",
  wpm: 130,
  acc: 98,
  stopOnLetter: false,
  bailedOut: false,
};

describe("qualifiesForSavedEventLog", () => {
  it("accepts a time 60 result at the minimum speed", () => {
    expect(qualifiesForSavedEventLog(result, true, config)).toBe(true);
  });

  it("rejects a funbox that can't get a pb", () => {
    expect(qualifiesForSavedEventLog(result, false, config)).toBe(false);
  });

  type Case = [string, typeof result, typeof config];
  it.each<Case>([
    ["a language key", result, { ...config, keys: ["englishtime60"] }],
    ["any of several keys", result, { ...config, keys: ["words10", "time60"] }],
    [
      "words 10",
      { ...result, mode: "words", mode2: "10" },
      { ...config, keys: ["words10"] },
    ],
  ])("accepts %s", (_name, r, c) => {
    expect(qualifiesForSavedEventLog(r, true, c)).toBe(true);
  });

  it.each<Case>([
    ["disabled", result, { ...config, enabled: false }],
    ["no keys", result, { ...config, keys: [] }],
    ["another language's key", result, { ...config, keys: ["germantime60"] }],
    ["below the minimum", { ...result, wpm: 129.99 }, config],
    ["time 15", { ...result, mode2: "15" }, config],
    ["words 60", { ...result, mode: "words" }, config],
    ["bailed out", { ...result, bailedOut: true }, config],
    ["stop on letter below 100%", { ...result, stopOnLetter: true }, config],
  ])("rejects %s", (_name, r, c) => {
    expect(qualifiesForSavedEventLog(r, true, c)).toBe(false);
  });
});
