import type { Setter } from "solid-js";

import type {
  CaretPosition,
  TestFocusState,
  WordsInputPosition,
} from "../../../states/test";
import type { WordsRender, WordToRender } from "../../../states/words-render";
import type { PaceCaretTarget } from "../../../test/engine/pace-caret";

/**
 * The test a Words instance shows: its render store and the test state its
 * layout reads. The local test's comes from `createLocalWordsTest`; a
 * spectated test would build its own. Display config stays global: a viewer
 * sees every test in their own config.
 */
export type WordsTest = {
  render: WordsRender;
  /** the test's active word: can be ahead of the rendered one */
  activeWordIndex: () => number;
  /** started and not over */
  isActive: () => boolean;
  isFinished: () => boolean;
  isZen: () => boolean;
  /** custom text: the wrapper height follows every layout */
  isCustom: () => boolean;
  /** time limited: show all lines doesn't apply */
  isTimed: () => boolean;
  /**
   * typing can wrap a word onto the next line (zen, slow timer): the layout
   * line jumps when it does. Otherwise the input blocks it
   */
  mayWrapWords: () => boolean;
  /** some word contains a newline */
  hasNewlines: () => boolean;
  /** the test reads right to left: the language, unless reversed */
  isRightToLeft: () => boolean;
  isLanguageRightToLeft: () => boolean;
  /** no spaces between words: words may wrap mid-word */
  isJoiningScript: () => boolean;
  isWordsHidden: () => boolean;
  isWrapperHidden: () => boolean;
  isReadAheadDisabled: () => boolean;
  isErrorBorderDisabled: () => boolean;
  /** test word `index`, also before it's rendered */
  getWord: (index: number) => WordToRender | undefined;
};

/**
 * The local typist around a Words instance: its input, focus and pace caret.
 * Absent for a test that isn't typed here: its caret always shows, nothing
 * follows it.
 */
export type WordsTypist = {
  /** the input has focus: the caret shows */
  isFocused: () => boolean;
  /** blurs the words */
  isOutOfFocus: () => boolean;
  /** typing: the caret stops blinking */
  isFocusMode: () => boolean;
  /** layout measures focused, then restores this */
  setFocusState: (state: TestFocusState) => void;
  /** moves the input onto the active word */
  setInputPosition: Setter<WordsInputPosition>;
  focusInput: () => void;
  /** scrolls the window to the active word on each call of its trigger */
  trackScrollRequest: () => void;
  setOutOfFocusMaxHeight: (height: number) => void;
  /** the layout sized the words wrapper */
  onWrapperSized: () => void;
  paceCaretTarget: () => PaceCaretTarget | undefined;
  /** where the main caret is heading, on each move */
  onCaretPosition: (position: CaretPosition) => void;
  onWrapperClick: () => void;
};
