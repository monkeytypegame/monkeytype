import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// opens indexedDB on import, which jsdom lacks
vi.mock("../../src/ts/theme", () => ({
  randomizeTheme: vi.fn(),
}));

import { __testing as configTesting } from "../../src/ts/config/testing";
import { createWordRegistry } from "../../src/ts/components/pages/test/word-registry";
import { localWordsRender } from "../../src/ts/states/words-render";
import { createWordsLayout } from "../../src/ts/components/pages/test/words-layout";
import { createRoot } from "solid-js";

// jsdom has no layout: words get a fake one, 5 per line
const wordsPerLine = 5;
const wordHeight = 30;
const wordMargin = 2; // top and bottom
const lineHeight = wordHeight + wordMargin * 2;

function isWord(el: HTMLElement): boolean {
  return el.classList.contains("word");
}

function fakeLayout(): void {
  vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(
    function (this: HTMLElement) {
      if (!isWord(this)) return 0;
      const index = Number(this.dataset["wordindex"]);
      // below the word's top margin, like in the browser
      return wordMargin + Math.floor(index / wordsPerLine) * lineHeight;
    },
  );
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(
    function (this: HTMLElement) {
      return isWord(this) ? wordHeight : 0;
    },
  );
  const getComputedStyle = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((el) => {
    const style = getComputedStyle(el);
    if (!(el instanceof HTMLElement) || !isWord(el)) return style;
    return {
      ...style,
      marginTop: `${wordMargin}px`,
      marginBottom: `${wordMargin}px`,
    };
  });
}

/** Renders #wordsWrapper > #words with `count` words, and lays them out. */
function renderWords(count: number, options: { timed: boolean }): HTMLElement {
  const wordsWrapper = document.createElement("div");
  const words = document.createElement("div");
  const registry = createWordRegistry();
  for (let i = 0; i < count; i++) {
    words.insertAdjacentHTML(
      "beforeend",
      `<div class="word" data-wordindex="${i}"><letter data-ui-element="letter">a</letter></div>`,
    );
    const word = words.lastElementChild as HTMLElement;
    const letter = word.firstElementChild as HTMLElement;
    registry.registerWord(i, {
      el: word,
      getLetter: (index) => (index === 0 ? letter : undefined),
      getLetterCount: () => 1,
    });
  }
  wordsWrapper.append(words);
  document.body.append(wordsWrapper);

  const dispose = createRoot((dispose) => {
    createWordsLayout(
      { render: localWordsRender, timed: options.timed },
      {
        registry,
        words: () => words,
        wordsWrapper: () => wordsWrapper,
        caret: () => undefined,
        paceCaret: () => undefined,
        tribeCarets: () => new Map(),
      },
    );
    return dispose;
  });
  // new words: laid out from scratch. The store stays empty, the fake words
  // are registered above
  localWordsRender.replaceWords([], { activeWordIndex: 0 });
  cleanups.push(() => {
    dispose();
    wordsWrapper.remove();
  });
  return wordsWrapper;
}

const cleanups: Array<() => void> = [];

describe("words wrapper height", () => {
  beforeEach(() => {
    fakeLayout();
  });

  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    vi.restoreAllMocks();
    configTesting.replaceConfig({});
  });

  it("shows three lines in a timed test", () => {
    configTesting.replaceConfig({ mode: "time", tapeMode: "off" });
    // 10 lines of words
    const wordsWrapper = renderWords(wordsPerLine * 10, { timed: true });

    expect(wordsWrapper.style.height).toBe(`${lineHeight * 3}px`);
  });

  it("shows three lines in a timed test with show all lines on", () => {
    configTesting.replaceConfig({
      mode: "time",
      tapeMode: "off",
      showAllLines: true,
    });
    const wordsWrapper = renderWords(wordsPerLine * 10, { timed: true });

    expect(wordsWrapper.style.height).toBe(`${lineHeight * 3}px`);
  });

  it("keeps three lines' height when the words fill fewer lines", () => {
    configTesting.replaceConfig({ mode: "words", tapeMode: "off" });
    // one line of words
    const wordsWrapper = renderWords(wordsPerLine, { timed: false });

    expect(wordsWrapper.style.height).toBe(`${lineHeight * 3}px`);
  });
});
