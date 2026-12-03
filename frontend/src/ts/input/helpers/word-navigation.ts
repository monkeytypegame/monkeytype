import { getConfig } from "../../config/store";
import { afterTestWordChange, beforeTestWordChange } from "./after-input";
import * as PaceCaret from "../../test/pace-caret";
import {
  getActiveWordIndex,
  incrementActiveWordIndex,
  decrementActiveWordIndex,
} from "../../test/engine/state";
import * as TestLogic from "../../test/test-logic";
import * as TestWords from "../../test/engine/test-words";
import { showLoaderBar, hideLoaderBar } from "../../states/loader-bar";
import { setInputElementValue } from "../input-element";
import { setAwaitingNextWord } from "../state";
import { DeleteInputType } from "../../test/engine/input-type";
import { measureWordBurst } from "../../test/engine/commands";
import { getInputForWord } from "../../test/engine/events/data";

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

  ret.lastBurst = measureWordBurst(now);

  PaceCaret.handleSpace(
    correctInsert,
    TestWords.words.getCurrent()?.textWithCommit ?? "",
  );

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

  if (inputType === "deleteWordBackward") {
    setInputElementValue("");
  } else if (inputType === "deleteContentBackward") {
    const word = getInputForWord(getActiveWordIndex());
    if (word.endsWith("\n") || word.endsWith(" ")) {
      setInputElementValue(word.slice(0, -1));
    } else {
      setInputElementValue(word);
    }
  }
  afterTestWordChange("back");
}
