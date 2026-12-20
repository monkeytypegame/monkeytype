import { afterEach, describe, expect, it } from "vitest";

import {
  cleanupTestPage,
  renderTestPage,
} from "../../../__harness__/test-page";

afterEach(async () => cleanupTestPage());

describe("clean test page", () => {
  it("shows the result automatically after the last word", async () => {
    const page = await renderTestPage({
      words: ["the", "fox"],
      cleanMode: true,
    });
    await page.type("the fox");
    await page.advance(1000);

    expect(page.phase()).toBe("finished");
    expect(page.resultScreen()).toEqual({ result: true, spinner: false });
    expect(document.querySelector("[data-clean-progress]")).toBeNull();
  });

  it("shows the countdown and opens the result when the timer ends", async () => {
    const page = await renderTestPage({
      cleanMode: true,
      config: { mode: "time", time: 3 },
    });
    const timer = (): string | null | undefined =>
      document.querySelector('[role="timer"][data-clean-progress]')
        ?.textContent;

    expect(timer()).toBe("3");
    await page.type(page.word(0).letters()[0]?.char ?? "");
    await page.advance(1100);
    expect(timer()).toBe("2");
    await page.advance(3000);

    expect(page.phase()).toBe("finished");
    expect(page.resultScreen()).toEqual({ result: true, spinner: false });
  });

  it("counts submitted words out of the selected total and resets on restart", async () => {
    const page = await renderTestPage({
      cleanMode: true,
      config: { mode: "words", words: 50 },
    });
    const progress = (): string | null | undefined =>
      document.querySelector("[data-clean-progress]")?.textContent;

    expect(progress()).toBe("0/50");
    const firstWord = page
      .word(0)
      .letters()
      .map(({ char }) => char)
      .join("");
    await page.type(firstWord);
    expect(progress()).toBe("0/50");
    await page.type(" ");
    expect(progress()).toBe("1/50");

    page.restart();
    await page.advance(1000);
    expect(progress()).toBe("0/50");
  });
});
