import { createEffect, JSXElement, on } from "solid-js";

import { focusInputElement } from "../../../input/input-element";
import {
  isFocusMode,
  isWordsInputFocused,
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
 * the window follow its active word.
 */
export function TestPageWords(props: {
  wordsWrapperRef: () => HTMLElement | undefined;
}): JSXElement {
  // the active word, as last laid out
  let activeWord: HTMLElement | undefined;

  const onActiveWordLayout = (
    word: HTMLElement | undefined,
    reason: "layout" | "resize",
  ): void => {
    activeWord = word;
    const wrapper = props.wordsWrapperRef();
    if (wrapper === undefined) return;
    positionWordsInput(word, wrapper);
    if (reason === "resize") focusInputElement(true);
    scrollWindowToActiveWord(word, wrapper, reason === "resize");
  };

  createEffect(
    on(
      trackScrollWindowToActiveWord,
      () => {
        const wrapper = props.wordsWrapperRef();
        if (wrapper === undefined) return;
        scrollWindowToActiveWord(activeWord, wrapper, true);
      },
      { defer: true },
    ),
  );

  return (
    <Words
      render={localWordsRender}
      isTestPage
      paceCaret
      wordsWrapperRef={props.wordsWrapperRef}
      focused={isWordsInputFocused()}
      blurred={showOutOfFocusWarning()}
      focusMode={isFocusMode()}
      finished={isTestFinished()}
      timed={isTimedTest()}
      resizeWrapperOnLineJump={getTestSettings().mode === "custom"}
      // the overflow guard (before-insert-text) is off in zen and with the
      // slow timer
      overflowGuarded={getTestSettings().mode !== "zen" && !isSlowTimer()}
      onActiveWordLayout={onActiveWordLayout}
      onMainCaretMove={setMainCaretPosition}
      onLineHeight={(height) => setOutOfFocusMaxHeight(height * 3)}
      onBeforeWrapperSize={() => setWordsWrapperHidden(false)}
    />
  );
}
