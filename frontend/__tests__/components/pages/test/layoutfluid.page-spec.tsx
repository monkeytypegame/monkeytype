import { afterEach, describe, expect, it } from "vitest";

import {
  cleanupTestPage,
  renderTestPage,
  type TestPageHarness,
} from "../../../__harness__/test-page";

afterEach(async () => cleanupTestPage());

const keymapText = (): string =>
  (
    document.querySelector('[data-ui-element="keymap"]')?.textContent ?? ""
  ).replace(/\s+/g, " ");

/**
 * Types the next correct character of the (random) words: a letter, or the
 * space after a finished word. Works for words of any length.
 */
function createTyper(page: TestPageHarness): () => Promise<void> {
  let wordIndex = 0;
  let letterIndex = 0;
  return async () => {
    const letters = page.word(wordIndex).letters();
    const letter = letters[letterIndex];
    if (letter === undefined) {
      await page.type(" ");
      wordIndex++;
      letterIndex = 0;
      return;
    }
    await page.type(letter.char);
    expect(page.word(wordIndex).letters()[letterIndex]?.state).toBe("correct");
    letterIndex++;
  };
}

describe("layoutfluid", () => {
  it("keeps the words input focused across the layout switches of a time test", async () => {
    const page = await renderTestPage({
      config: {
        mode: "time",
        time: 15,
        funbox: ["layoutfluid"],
        customLayoutfluid: ["qwerty", "dvorak", "colemak"],
      },
    });
    const input = document.querySelector("#wordsInput") as HTMLTextAreaElement;
    const typingTest = document.querySelector("#typingTest") as HTMLElement;
    expect(input).not.toBe(null);
    const typeNext = createTyper(page);

    // the user is typing: the input has the focus
    input.focus();
    await typeNext();
    expect(page.phase()).toBe("active");
    expect(document.activeElement).toBe(input);

    // a switch writes keymapLayout, refetching the keymap's layout: reading
    // it must not suspend the page's Suspense, which would take the typing
    // area out of the document and blur the input
    for (const expectedKeymap of ["dvorak", "colemak"]) {
      await page.advance(5000);
      expect(page.phase()).toBe("active");
      expect(document.querySelector("#typingTest")).toBe(typingTest);
      expect(typingTest.isConnected).toBe(true);
      expect(document.querySelector("#wordsInput")).toBe(input);
      expect(input.isConnected).toBe(true);
      expect(document.activeElement).toBe(input);
      // the keymap shows the switched layout
      await page.frame();
      expect(keymapText()).toContain(expectedKeymap);
      // and the user can keep typing
      await typeNext();
    }
  });
});
