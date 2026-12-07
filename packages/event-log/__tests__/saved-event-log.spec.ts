import { describe, expect, it } from "vitest";
import { getSavedEventLogSlot } from "../src/saved-event-log";

const config = { enabled: true, minWpm: 130, keys: ["time60"] };
const result: Parameters<typeof getSavedEventLogSlot>[0] = {
  mode: "time",
  mode2: "60",
  language: "english",
  wpm: 130,
  acc: 98,
  stopOnLetter: false,
  bailedOut: false,
};

describe("getSavedEventLogSlot", () => {
  it("accepts a time 60 result at the minimum speed", () => {
    expect(getSavedEventLogSlot(result, true, config)).toBe("time60");
  });

  it("rejects a funbox that can't get a pb", () => {
    expect(getSavedEventLogSlot(result, false, config)).toBeUndefined();
  });

  type Case = [string, typeof result, string[], string];
  it.each<Case>([
    ["a language key", result, ["englishtime60"], "englishtime60"],
    [
      "the first matching key",
      result,
      ["words10", "englishtime60", "time60"],
      "englishtime60",
    ],
    [
      "any mode",
      { ...result, mode: "words", mode2: "10" },
      ["time60", "words10"],
      "words10",
    ],
  ])("returns %s", (_name, r, keys, slot) => {
    expect(getSavedEventLogSlot(r, true, { ...config, keys })).toBe(slot);
  });

  type RejectCase = [string, typeof result, typeof config];
  it.each<RejectCase>([
    ["disabled", result, { ...config, enabled: false }],
    ["no keys", result, { ...config, keys: [] }],
    ["another language's key", result, { ...config, keys: ["germantime60"] }],
    ["below the minimum", { ...result, wpm: 129.99 }, config],
    ["time 15", { ...result, mode2: "15" }, config],
    ["words 60", { ...result, mode: "words" }, config],
    ["bailed out", { ...result, bailedOut: true }, config],
    ["stop on letter below 100%", { ...result, stopOnLetter: true }, config],
  ])("rejects %s", (_name, r, c) => {
    expect(getSavedEventLogSlot(r, true, c)).toBeUndefined();
  });
});
