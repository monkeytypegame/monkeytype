import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BotDetectedHelpModal } from "../../../src/ts/components/modals/bot-detected-help/BotDetectedHelpModal";
import { botDetectedHelpQuestions } from "../../../src/ts/components/modals/bot-detected-help/questions";
import { hideModal, showModal } from "../../../src/ts/states/modals";

const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";
const LINUX = "Mozilla/5.0 (X11; Linux x86_64)";
const MOBILE = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36";

describe("components/modals/bot-detected-help/BotDetectedHelpModal.tsx", () => {
  // The ruled-out list lives in localStorage behind a signal the modal reads on
  // open, so every test starts from an empty one.
  beforeEach(() => {
    localStorage.clear();
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.show = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    hideModal("BotDetectedHelp");
  });

  /** Opens the modal on the given platform, unmounting any previous one. */
  function open(userAgent = WINDOWS): void {
    cleanup();
    vi.stubGlobal("navigator", { userAgent });
    showModal("BotDetectedHelp");
    render(() => <BotDetectedHelpModal />);
  }

  function question(index: number): (typeof botDetectedHelpQuestions)[number] {
    const found = botDetectedHelpQuestions[index];
    if (found === undefined) throw new Error(`no question at ${index}`);
    return found;
  }

  /** The instructions as they are rendered: each line trimmed, blank lines
   * kept as the break between the reason and the bullets. */
  function instructions(index: number): string {
    return question(index)
      .instructions.split("\n")
      .map((line) => line.trim())
      .join("\n")
      .trim();
  }

  /** The instructions element, matched on its text rather than a substring. */
  function instructionsShown(index: number): boolean {
    const expected = instructions(index);
    return [...document.querySelectorAll("#BotDetectedHelpModal div")].some(
      (el) => el.textContent === expected,
    );
  }

  function clickButton(text: string): void {
    const button = screen.getByText(text).closest("button");
    if (button === null) throw new Error(`"${text}" is not in a button`);
    fireEvent.click(button);
  }

  // document.querySelector is mocked in this project's setup, so read the body
  function shownText(): string {
    return document.body.textContent ?? "";
  }

  function exhausted(): boolean {
    return shownText().includes("You found a new problem");
  }

  it("asks the first question", () => {
    open();

    expect(screen.getByText(question(0).title)).toBeInTheDocument();
  });

  it("asks the next question on a no", () => {
    open();

    clickButton("no");

    expect(screen.queryByText(question(0).title)).toBeNull();
    expect(screen.getByText(question(1).title)).toBeInTheDocument();
  });

  it("shows the fix on a yes, and carries on when it is still happening", () => {
    open();

    clickButton("yes");

    // the instructions keep their line breaks, so the steps read as steps
    expect(instructionsShown(0)).toBe(true);

    clickButton("still happening");

    expect(screen.getByText(question(1).title)).toBeInTheDocument();
  });

  it("closes when the fix worked", async () => {
    open();

    clickButton("yes");
    clickButton("this fixed it");

    await waitFor(() => {
      expect(instructionsShown(0)).toBe(false);
    });
  });

  it("picks up where it left off the next time it is opened", () => {
    open();

    clickButton("no");

    hideModal("BotDetectedHelp");
    open();

    // the ruled-out question is not asked again
    expect(screen.queryByText(question(0).title)).toBeNull();
    expect(screen.getByText(question(1).title)).toBeInTheDocument();
  });

  it("asks the linux question only on linux", () => {
    open(LINUX);

    // the two questions everyone is asked, leaving the linux one
    clickButton("no");
    clickButton("no");

    expect(screen.getByText(question(2).title)).toBeInTheDocument();
  });

  it("asks the power toys question only on windows", () => {
    open(WINDOWS);

    // the two questions everyone is asked, leaving the windows one
    clickButton("no");
    clickButton("no");

    expect(screen.getByText(question(3).title)).toBeInTheDocument();
  });

  it("asks the mobile question only on mobile", () => {
    open(MOBILE);

    // the two questions everyone is asked, then the mobile one
    clickButton("no");
    clickButton("no");

    expect(screen.getByText(question(4).title)).toBeInTheDocument();
  });

  it("doesn't ask the windows question on linux", () => {
    open(LINUX);

    clickButton("no");
    clickButton("no");

    expect(screen.queryByText(question(3).title)).toBeNull();
    expect(screen.getByText(question(2).title)).toBeInTheDocument();
  });

  it("says so when there is nothing left to ask, and can start over", () => {
    open(WINDOWS);

    // rule out every question that applies to this platform
    let asked = 0;
    while (!exhausted()) {
      if (asked++ >= botDetectedHelpQuestions.length) {
        throw new Error("the questionnaire never ran out");
      }
      clickButton("no");
    }

    expect(shownText()).toContain("You found a new problem");

    // ...and the ways to report it
    expect(screen.getByText("email").closest("a")).toHaveAttribute(
      "href",
      "mailto:contact@monkeytype.com?subject=[BotDetected]",
    );
    expect(screen.getByText("discord").closest("a")).toHaveAttribute(
      "href",
      "https://discord.com/channels/713194177403420752/713195115275091969",
    );

    clickButton("start over");

    expect(screen.getByText(question(0).title)).toBeInTheDocument();
  });
});
