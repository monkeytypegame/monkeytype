import { createEffect, JSXElement, on } from "solid-js";

import { focusInputElement } from "../../../input/input-element";
import {
  isFocusMode,
  isWordsInputFocused,
  isWordsWrapperHidden,
  setMainCaretPosition,
  setOutOfFocusMaxHeight,
  setWordsWrapperHidden,
  showOutOfFocusWarning,
  trackScrollWindowToActiveWord,
} from "../../../states/test";
import { localWordsRender } from "../../../states/words-render";
import { isTestFinished } from "../../../test/engine/state";
import { getTestSettings } from "../../../test/engine/test-settings";
import { isSlowTimer } from "../../../test/engine/test-timer";
import { positionWordsInput, scrollWindowToActiveWord } from "./active-word";
import { focusWordsEvent } from "./focus-words";
import { Words } from "./Words";

function isTimedTest(): boolean {
  const settings = getTestSettings();
  return (
    settings.mode === "time" ||
    (settings.mode === "custom" &&
      (settings.customText.limit.mode === "time" ||
        settings.customText.limit.value === 0))
  );
}

/**
 * The local test's Words: follows the local player, and the words input and
 * the window follow its active word. Clicking the words focuses them.
 */
export function TestPageWords(props: {
  /** inside the words wrapper: the words input, the out of focus warning */
  children?: JSXElement;
}): JSXElement {
  // the active word and its wrapper, as last laid out
  let laidOut: { word: HTMLElement | undefined; wordsWrapper: HTMLElement };

  createEffect(
    on(
      trackScrollWindowToActiveWord,
      () => {
        if (laidOut === undefined) return;
        scrollWindowToActiveWord(laidOut.word, laidOut.wordsWrapper, true);
      },
      { defer: true },
    ),
  );

  return (
    <Words
      render={localWordsRender}
      isTestPage
      paceCaret
      hidden={isWordsWrapperHidden()}
      onClick={() => focusWordsEvent.dispatch({ force: false })}
      focused={isWordsInputFocused()}
      blurred={showOutOfFocusWarning()}
      focusMode={isFocusMode()}
      finished={isTestFinished()}
      timed={isTimedTest()}
      resizeWrapperOnLineJump={getTestSettings().mode === "custom"}
      // the overflow guard (before-insert-text) is off in zen and with the
      // slow timer
      overflowGuarded={getTestSettings().mode !== "zen" && !isSlowTimer()}
      onActiveWordLayout={({ word, wordsWrapper, reason }) => {
        laidOut = { word, wordsWrapper };
        positionWordsInput(word, wordsWrapper);
        if (reason === "resize") focusInputElement(true);
        scrollWindowToActiveWord(word, wordsWrapper, reason === "resize");
      }}
      onMainCaretMove={setMainCaretPosition}
      onLineHeight={(height) => setOutOfFocusMaxHeight(height * 3)}
      onBeforeWrapperSize={() => setWordsWrapperHidden(false)}
    >
      {props.children}
    </Words>
  );
}
