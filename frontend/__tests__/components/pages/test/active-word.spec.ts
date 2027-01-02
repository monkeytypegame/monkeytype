import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { scrollWindowToActiveWord } from "../../../../src/ts/components/pages/test/active-word";
import { __testing as configTesting } from "../../../../src/ts/config/testing";
import { setTestPhase } from "../../../../src/ts/test/engine/state";

const WINDOW_HEIGHT = 600;
const WORD_HEIGHT = 50;

describe("scrollWindowToActiveWord", () => {
  beforeEach(() => {
    vi.stubGlobal("innerHeight", WINDOW_HEIGHT);
    configTesting.replaceConfig({ funbox: [] });
    setTestPhase("active");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setTestPhase("idle");
  });

  /** Whether the window scrolls with the active word's top edge at `top`. */
  function scrolls(
    top: number,
    { wrapperHeight = WINDOW_HEIGHT * 2, allowScrollUp = false } = {},
  ): boolean {
    const word = document.createElement("div");
    vi.spyOn(word, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, top, 100, WORD_HEIGHT),
    );
    word.scrollIntoView = vi.fn();
    const wrapper = document.createElement("div");
    vi.spyOn(wrapper, "offsetHeight", "get").mockReturnValue(wrapperHeight);

    scrollWindowToActiveWord(word, wrapper, allowScrollUp);
    return vi.mocked(word.scrollIntoView).mock.calls.length > 0;
  }

  it("scrolls once the word is below the center", () => {
    expect(scrolls(400)).toBe(true);
    expect(scrolls(100)).toBe(false);
  });

  it("scrolls back to a word above the center only when allowed to", () => {
    expect(scrolls(100, { allowScrollUp: true })).toBe(true);
  });

  it("doesn't scroll when the words fit on the screen", () => {
    expect(scrolls(400, { wrapperHeight: WINDOW_HEIGHT / 2 })).toBe(false);
  });

  describe("with the upside down funbox", () => {
    beforeEach(() => {
      configTesting.replaceConfig({ funbox: ["upside_down"] });
    });

    it("scrolls up to the next lines, which are above", () => {
      expect(scrolls(100)).toBe(true);
    });

    it("scrolls down to the first word, which is at the bottom", () => {
      expect(scrolls(WINDOW_HEIGHT * 3)).toBe(true);
    });
  });
});
