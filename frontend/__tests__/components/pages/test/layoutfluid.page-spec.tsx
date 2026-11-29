import { afterEach, describe, expect, it } from "vitest";

import {
  cleanupTestPage,
  renderTestPage,
} from "../../../__harness__/test-page";

afterEach(async () => cleanupTestPage());

const keymapText = (): string =>
  (
    document.querySelector('[data-ui-element="keymap"]')?.textContent ?? ""
  ).replace(/\s+/g, " ");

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

    // the first word of a time test is random, so read the letters from the
    // rendered word instead of assuming the text
    const letter = (index: number): string => {
      const l = page.word(0).letters()[index];
      if (l === undefined) throw new Error(`expected letter ${index}`);
      return l.char;
    };

    // the user is typing: the input has the focus
    input.focus();
    await page.type(letter(0));
    expect(page.phase()).toBe("active");
    expect(document.activeElement).toBe(input);

    // the layout switches re-render the keymap (refetched asynchronously),
    // without removing the typing area from the DOM: moving the focused
    // input blurs it
    for (const [i, expectedKeymap] of ["dvorak", "colemak"].entries()) {
      await page.advance(5000);
      expect(page.phase()).toBe("active");
      // the typing area is the same node, still in the DOM and focused
      expect(document.querySelector("#typingTest")).toBe(typingTest);
      expect(typingTest.isConnected).toBe(true);
      expect(document.querySelector("#wordsInput")).toBe(input);
      expect(input.isConnected).toBe(true);
      expect(document.activeElement).toBe(input);
      // the keymap shows the switched layout
      await page.frame();
      expect(keymapText()).toContain(expectedKeymap);
      // and the user can keep typing
      await page.type(letter(i + 1));
      expect(page.word(0).letters()[i + 1]?.state).toBe("correct");
    }
  });
});
