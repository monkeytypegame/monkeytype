import { describe, expect, it } from "vitest";
import { CustomTextSettings } from "@monkeytype/schemas/results";
import {
  MAX_CUSTOM_TEXT_CHARACTERS,
  MAX_CUSTOM_TEXT_ENTRIES,
  limitCustomText,
} from "../../src/ts/tribe/custom-text-limit";

const settings = (text: string[]): CustomTextSettings => ({
  text,
  mode: "repeat",
  pipeDelimiter: false,
  limit: { mode: "word", value: 10 },
});

describe("limitCustomText", () => {
  it("leaves a text within the limits alone", () => {
    const within = settings(["the", "quick", "fox"]);
    expect(limitCustomText(within)).toEqual({
      settings: within,
      trimmed: false,
    });
  });

  it("keeps the first MAX_CUSTOM_TEXT_ENTRIES entries", () => {
    const words = Array.from({ length: 1500 }, (_, i) => `w${i}`);
    const { settings: limited, trimmed } = limitCustomText(settings(words));
    expect(trimmed).toBe(true);
    expect(limited.text).toEqual(words.slice(0, MAX_CUSTOM_TEXT_ENTRIES));
    expect(limited.mode).toBe("repeat");
  });

  it("stops at MAX_CUSTOM_TEXT_CHARACTERS, cutting the last entry", () => {
    const sections = ["a".repeat(3000), "b".repeat(3000), "c"];
    const { settings: limited, trimmed } = limitCustomText(settings(sections));
    expect(trimmed).toBe(true);
    expect(limited.text).toEqual([
      "a".repeat(3000),
      "b".repeat(MAX_CUSTOM_TEXT_CHARACTERS - 3000),
    ]);
  });

  it("keeps a text of exactly the limits", () => {
    const exact = settings(
      Array.from({ length: MAX_CUSTOM_TEXT_ENTRIES }, () => "abcde"),
    );
    expect(limitCustomText(exact).trimmed).toBe(false);
  });
});
