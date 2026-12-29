import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { generateWords, getNextWord } = vi.hoisted(() => ({
  generateWords: vi.fn(),
  getNextWord: vi.fn(),
}));

vi.mock("../../src/ts/test/engine/words-generator", () => ({
  generateWords,
  getNextWord,
  areAllWordsGenerated: () => false,
}));
vi.mock("../../src/ts/utils/json-data", () => ({
  getLanguage: async () => ({ name: "english", words: ["a"] }),
  getLayout: async () => ({}),
}));

import {
  areSpectatorWordsReady,
  followWord,
  spectatorWordsRender,
  startSpectating,
  stopSpectating,
} from "../../src/ts/tribe/spectator-words";

async function spectate(): Promise<void> {
  startSpectating(1);
  await vi.waitFor(() => expect(areSpectatorWordsReady()).toBe(true));
}

describe("followWord", () => {
  const setActiveWord = vi.spyOn(spectatorWordsRender, "setActiveWord");
  const replaceWords = vi.spyOn(spectatorWordsRender, "replaceWords");
  const isWordRendered = vi.spyOn(spectatorWordsRender, "isWordRendered");

  beforeEach(async () => {
    generateWords.mockReset().mockResolvedValue({
      words: Array.from({ length: 100 }, () => "word "),
      sectionIndexes: Array.from({ length: 100 }, () => 0),
    });
    getNextWord.mockReset().mockResolvedValue({
      word: "word ",
      sectionIndex: 0,
    });
    await spectate();
    setActiveWord.mockClear();
    replaceWords.mockClear();
    isWordRendered.mockReset().mockReturnValue(true);
  });
  afterEach(() => {
    stopSpectating();
  });

  it("generates up to 100 words ahead of the followed word", async () => {
    followWord(10);
    await vi.waitFor(() => expect(getNextWord).toHaveBeenCalledTimes(11));
    expect(setActiveWord).toHaveBeenCalledExactlyOnceWith(10, "forward");
  });

  it("catches up with a far away word in steps, letting the page render", async () => {
    followWord(1000);
    // follows the last word there is meanwhile
    expect(setActiveWord).toHaveBeenLastCalledWith(99, "forward");
    // a timer still gets its turn long before every word is there
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getNextWord.mock.calls.length).toBeLessThanOrEqual(200);

    await vi.waitFor(() =>
      expect(setActiveWord).toHaveBeenLastCalledWith(1000, "forward"),
    );
    await vi.waitFor(() => expect(getNextWord).toHaveBeenCalledTimes(1001));
  });

  it("stops generating once the race is over", async () => {
    followWord(100_000);
    await new Promise((resolve) => setTimeout(resolve, 0));
    stopSpectating();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const calls = getNextWord.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(getNextWord).toHaveBeenCalledTimes(calls);
    expect(calls).toBeLessThan(1000);
  });

  it("lays the words out again for a removed word, but not over and over", async () => {
    isWordRendered.mockReturnValue(false);
    followWord(80);
    followWord(5);
    await vi.waitFor(() => expect(replaceWords).toHaveBeenCalledTimes(1));
    for (let i = 0; i < 5; i++) {
      followWord(80);
      followWord(5);
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(replaceWords).toHaveBeenCalledTimes(1);
  });
});
