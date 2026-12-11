import { describe, expect, it } from "vitest";
import * as MissedWordsHistory from "../../../src/ts/test/engine/missed-words-history";

describe("missed words history", () => {
  it("sums counts across tests", () => {
    MissedWordsHistory.add({ the: 2, of: 1 });
    MissedWordsHistory.add({ the: 3 });
    expect(MissedWordsHistory.get()).toEqual({ the: 5, of: 1 });
  });

  it("ignores tests without misses", () => {
    const before = MissedWordsHistory.get();
    MissedWordsHistory.add({});
    expect(MissedWordsHistory.get()).toEqual(before);
  });

  it("keeps only the most-missed words", () => {
    const many = Object.fromEntries(
      Array.from({ length: MissedWordsHistory.MAX_WORDS + 10 }, (_, i) => [
        `w${i}`,
        i + 1,
      ]),
    );
    const merged = MissedWordsHistory.merge({}, many);
    expect(Object.keys(merged)).toHaveLength(MissedWordsHistory.MAX_WORDS);
    expect(merged["w0"]).toBeUndefined();
    expect(merged[`w${MissedWordsHistory.MAX_WORDS + 9}`]).toBe(
      MissedWordsHistory.MAX_WORDS + 10,
    );
  });
});
