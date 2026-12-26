import { getConfig } from "../../config/store";
import { afterTestWordChange, beforeTestWordChange } from "./after-input";
import * as PaceCaret from "../../test/engine/pace-caret";
import {
  getActiveWordIndex,
  incrementActiveWordIndex,
  decrementActiveWordIndex,
} from "../../test/engine/state";
import * as TestLogic from "../../test/test-logic";
import * as TestWords from "../../test/engine/test-words";
import {
  getActiveFunboxesWithFunction,
  isFunboxActiveWithProperty,
} from "../../test/engine/funbox/list";
import * as Funbox from "../../test/engine/funbox/funbox";
import { showLoaderBar, hideLoaderBar } from "../../states/loader-bar";
import { setInputElementValue } from "../input-element";
import { setAwaitingNextWord } from "../state";
import { DeleteInputType } from "@monkeytype/schemas/event-log";
import { measureWordBurst } from "../../test/engine/commands";
import {
  getCurrentInput,
  getInputForWord,
} from "../../test/engine/events/data";

type GoToNextWordParams = {
  correctInsert: boolean;
  now: number;
};

type GoToNextWordReturn = {
  increasedWordIndex: boolean;
  lastBurst: number | null;
};

export async function goToNextWord({
  correctInsert,
  now,
}: GoToNextWordParams): Promise<GoToNextWordReturn> {
  const ret: GoToNextWordReturn = {
    increasedWordIndex: false,
    lastBurst: null,
  };

  beforeTestWordChange("forward");

  for (const fb of getActiveFunboxesWithFunction("handleSpace")) {
    fb.functions.handleSpace({
      current: getCurrentInput,
      forWord: getInputForWord,
    });
  }

  ret.lastBurst = measureWordBurst(now);

  PaceCaret.handleSpace(
    correctInsert,
    TestWords.words.getCurrent()?.textWithCommit ?? "",
  );

  const nextWordText = TestWords.words.get(getActiveWordIndex() + 1)?.text;
  if (nextWordText !== undefined) Funbox.toggleScript(nextWordText);

  const lastWord = getActiveWordIndex() >= TestWords.words.length - 1;
  if (lastWord) {
    setAwaitingNextWord(true);
    showLoaderBar();
    await TestLogic.addWord();
    hideLoaderBar();
    setAwaitingNextWord(false);
  } else {
    void TestLogic.addWord();
  }

  if (
    getActiveWordIndex() < TestWords.words.length - 1 ||
    getConfig.mode === "zen"
  ) {
    ret.increasedWordIndex = true;
    incrementActiveWordIndex();
  }

  setInputElementValue("");
  afterTestWordChange("forward");

  return ret;
}

export function goToPreviousWord(inputType: DeleteInputType): void {
  if (getActiveWordIndex() === 0) {
    setInputElementValue("");
    return;
  }

  beforeTestWordChange("back");

  decrementActiveWordIndex();

  const word = TestWords.words.get(getActiveWordIndex())?.text;
  if (word !== undefined) Funbox.toggleScript(word);

  const nospaceEnabled = isFunboxActiveWithProperty("nospace");

  if (inputType === "deleteWordBackward") {
    setInputElementValue("");
  } else if (inputType === "deleteContentBackward") {
    const word = getInputForWord(getActiveWordIndex());
    if (nospaceEnabled) {
      // nospace has no separator, so the prior word's commit was its last
      // letter; a single backspace deletes that letter (same as non-nospace
      // deletes the separator below)
      setInputElementValue(word.slice(0, -1));
    } else if (word.endsWith("\n") || word.endsWith(" ")) {
      setInputElementValue(word.slice(0, -1));
    } else {
      setInputElementValue(word);
    }
  }
  afterTestWordChange("back");
}
