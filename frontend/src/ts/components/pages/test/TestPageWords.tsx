import { createEffect, JSXElement, on } from "solid-js";

import { focusInputElement } from "../../../input/input-element";
import {
  isWordsWrapperHidden,
  trackScrollWindowToActiveWord,
} from "../../../states/test";
import { positionWordsInput, scrollWindowToActiveWord } from "./active-word";
import { focusWordsEvent } from "./focus-words";
import { Words } from "./Words";

/**
 * The test page's Words: the words input and the window follow its active
 * word. Clicking the words focuses them.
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
      hidden={isWordsWrapperHidden()}
      onClick={() => focusWordsEvent.dispatch({ force: false })}
      onActiveWordLayout={({ word, wordsWrapper, reason }) => {
        laidOut = { word, wordsWrapper };
        positionWordsInput(word, wordsWrapper);
        if (reason === "resize") focusInputElement(true);
        scrollWindowToActiveWord(word, wordsWrapper, reason === "resize");
      }}
    >
      {props.children}
    </Words>
  );
}
