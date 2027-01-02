import { getConfig } from "../../../config/store";
import { isTestRightToLeft, setWordsInputPosition } from "../../../states/test";
import { isTestActive } from "../../../test/engine/state";
import { convertRemToPixels } from "../../../utils/numbers";

/**
 * Moves the words input onto the local test's active word, once it got its
 * final position (after line jump, tape scroll). `undefined`: not rendered.
 */
export function positionWordsInput(
  activeWord: HTMLElement | undefined,
  wordsWrapper: HTMLElement,
): void {
  if (activeWord === undefined) {
    setWordsInputPosition((position) => ({
      ...position,
      centerY: 0,
      left: 0,
    }));
    return;
  }

  const letterHeight = convertRemToPixels(getConfig.fontSize);
  // the middle of the letters, +1 for half of border
  const centerY = activeWord.offsetTop + letterHeight / 2 + 1;

  const maxWidth =
    getConfig.tapeMode !== "off" ? 100 - getConfig.tapeMargin : undefined;
  const width = Math.max(activeWord.offsetWidth, letterHeight);

  let left: number;
  if (getConfig.tapeMode !== "off") {
    left = wordsWrapper.offsetWidth * (getConfig.tapeMargin / 100);
  } else if (activeWord.offsetWidth < letterHeight && isTestRightToLeft()) {
    left = activeWord.offsetLeft - letterHeight;
  } else {
    left = Math.max(0, activeWord.offsetLeft);
  }

  setWordsInputPosition({ centerY, left, width, maxWidth });
}

/**
 * Scrolls the window so the active word is in its center, if the words
 * wrapper doesn't fit on it and the word is below the center (unless
 * allowed to scroll up, or upside down). Only during a test: before it,
 * TestPage keeps the test in view.
 */
export function scrollWindowToActiveWord(
  activeWord: HTMLElement | undefined,
  wordsWrapper: HTMLElement,
  allowScrollUp: boolean,
): void {
  if (!isTestActive()) return;
  if (activeWord === undefined) return;
  const windowHeight = window.innerHeight;

  // dont do anything if the wrapper can fit on screen
  if (wordsWrapper.offsetHeight < windowHeight) return;

  const activeWordBelowCenter =
    activeWord.getBoundingClientRect().top > windowHeight / 2;

  // the page is rotated: the next lines are above, not below
  const isUpsideDown = getConfig.funbox.includes("upside_down");

  // only scroll down unless allowed to scroll up
  if (!activeWordBelowCenter && !allowScrollUp && !isUpsideDown) return;

  activeWord.scrollIntoView({ block: "center" });
}
