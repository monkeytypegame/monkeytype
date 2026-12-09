import { getConfig } from "../../../config/store";
import { focusInputElement } from "../../../input/input-element";
import {
  isErrorBorderDisabled,
  isFocusMode,
  isJoiningScript,
  isLanguageRightToLeft,
  isReadAheadDisabled,
  isTestRightToLeft,
  isWordsHidden,
  isWordsInputFocused,
  isWordsWrapperHidden,
  setMainCaretPosition,
  setOutOfFocusMaxHeight,
  setTestFocusState,
  setWordsInputPosition,
  setWordsWrapperHidden,
  showOutOfFocusWarning,
  trackScrollWindowToActiveWord,
} from "../../../states/test";
import { testWordsRender } from "../../../states/words-render";
import { paceCaretTarget } from "../../../test/engine/pace-caret";
import {
  getActiveWordIndex,
  isTestActive,
  isTestFinished,
  wordsHaveNewline,
} from "../../../test/engine/state";
import { getTestSettings } from "../../../test/engine/test-settings";
import { isSlowTimer } from "../../../test/engine/test-timer";
import * as TestWords from "../../../test/engine/test-words";
import { focusWordsEvent } from "./focus-words";
import type { WordsCaret, WordsTest, WordsTypist } from "./words-test";

function isTimedTest(): boolean {
  const settings = getTestSettings();
  return (
    settings.mode === "time" ||
    (settings.mode === "custom" && settings.customText.limit.mode === "time") ||
    (settings.mode === "custom" && settings.customText.limit.value === 0)
  );
}

const isZen = (): boolean => getTestSettings().mode === "zen";

/** The local test, as Words shows it. */
export const localWordsTest: WordsTest = {
  render: testWordsRender,
  activeWordIndex: getActiveWordIndex,
  isActive: isTestActive,
  isFinished: isTestFinished,
  isZen,
  isCustom: () => getTestSettings().mode === "custom",
  isTimed: isTimedTest,
  // the input blocks a word wrapping (before-insert-text), except in zen and
  // with the slow timer, which skips that check
  mayWrapWords: () => isZen() || isSlowTimer(),
  hasNewlines: wordsHaveNewline,
  isRightToLeft: isTestRightToLeft,
  isLanguageRightToLeft,
  isJoiningScript,
  isWordsHidden,
  isWrapperHidden: isWordsWrapperHidden,
  isReadAheadDisabled,
  isErrorBorderDisabled,
  getWord: (index) => TestWords.words.get(index),
};

/** The local typist: #wordsInput and its focus. */
export const localWordsTypist: WordsTypist = {
  isFocused: isWordsInputFocused,
  isOutOfFocus: showOutOfFocusWarning,
  isFocusMode,
  setFocusState: setTestFocusState,
  setInputPosition: setWordsInputPosition,
  focusInput: () => focusInputElement(true),
  trackScrollRequest: trackScrollWindowToActiveWord,
  setOutOfFocusMaxHeight,
  onWrapperSized: () => setWordsWrapperHidden(false),
  onCaretPosition: setMainCaretPosition,
  onWrapperClick: () => focusWordsEvent.dispatch({ force: false }),
};

/** The local test's pace caret. */
export const localPaceCaret: WordsCaret = {
  element: "paceCaret",
  id: "paceCaret",
  style: () => getConfig.paceCaretStyle,
  target: paceCaretTarget,
  debug: true,
};
