import { getConfig } from "../../config/store";
// the spec's one documented exception: a synchronous measurement exported by
// Words
// oxlint-disable-next-line no-restricted-imports
import { wouldActiveWordOverflow } from "../../components/pages/test/words-layout";
import * as TestWords from "../../test/engine/test-words";
import { isFunboxActiveWithProperty } from "../../test/engine/funbox/list";
import { getInputElementValue } from "../input-element";
import { isAwaitingNextWord } from "../state";
import { isRestartAnimating } from "../../states/test";
import { isRaceActive, isTribeTest } from "../../states/tribe";
import {
  isTestRestarting,
  isTestFinished,
  wordsHaveNewline,
} from "../../test/engine/state";
import { isSlowTimer } from "../../test/engine/test-timer";
import { shouldGoToNextWord } from "../helpers/validation";
import { getCommitCharacterType, normalizeData } from "../helpers/util";
import { getCurrentInput } from "../../test/engine/events/data";
import { isSpace } from "@monkeytype/util/strings";

/**
 * Handles logic before inserting text into the input element.
 * @param data - The text data to be inserted.
 * @returns Whether to prevent the default insertion behavior.
 */
export function onBeforeInsertText(data: string): boolean {
  if (isTestRestarting() || isRestartAnimating()) {
    return true;
  }

  if (isAwaitingNextWord()) {
    return true;
  }

  if (isTestFinished()) {
    return true;
  }

  // a tribe race takes no text before go. Keydown blocks keyboards, but not
  // what arrives without a keydown (virtual keyboards, IME, paste)
  if (isTribeTest() && !isRaceActive()) {
    return true;
  }

  //only allow newlines if the test has newlines or in zen mode
  if (data === "\n" && !wordsHaveNewline() && getConfig.mode !== "zen") {
    return true;
  }

  //prevent space in nospace funbox
  if (isSpace(data) && isFunboxActiveWithProperty("nospace")) {
    return true;
  }

  const { inputValue } = getInputElementValue();
  const currentWordObj = TestWords.words.getCurrent();
  const currentWordTextWithCommit = currentWordObj?.textWithCommit ?? "";
  const currentWordTextDisplay = currentWordObj?.display ?? "";

  //normalize visually-equivalent chars (e.g. IME U+3000 space) to the target
  //char, matching onInsertText, so commit classification is consistent
  data = normalizeData(data, inputValue, currentWordTextWithCommit);

  const commitCharacterType = getCommitCharacterType({
    data,
    inputValue,
    targetWord: currentWordTextWithCommit,
  });

  //prevent separator from being inserted if input is empty
  //some conditions may override this
  //the hard delete on error variants need the separator to reach onInsertText
  //so it can be counted as a mistake and send the user back a word - it can
  //never be a mistake in zen, so dont let it through there
  const deleteOnErrorIsHard =
    getConfig.mode !== "zen" &&
    (getConfig.deleteOnError === "letter_hard" ||
      getConfig.deleteOnError === "word_hard");
  const allowFirstSeparator =
    getConfig.strictSpace ||
    getConfig.difficulty !== "normal" ||
    deleteOnErrorIsHard;
  if (isSpace(data) && inputValue === "" && !allowFirstSeparator) {
    return true;
  }

  // block input if the word is too long
  const inputLimit =
    getConfig.mode === "zen" ? 30 : currentWordTextWithCommit.length + 20;
  const overLimit = inputValue.length >= inputLimit;
  const goingToNextWord = shouldGoToNextWord({
    data,
    inputValue,
    targetWord: currentWordTextWithCommit,
    commitCharacterType,
  });

  if (overLimit && !goingToNextWord) {
    console.error("Hitting word limit");
    return true;
  }

  // prevent the word from jumping to the next line if the word is too long
  // this will not work for the first word of each line, but that has a low chance of happening
  const dataIsNotFalsy = data !== null && data !== "";
  const inputIsLongerThanOrEqualToWord =
    getCurrentInput().length >= currentWordTextDisplay.length;

  if (
    !isSlowTimer() && // don't do this check if slow timer is active
    dataIsNotFalsy &&
    !getConfig.blindMode &&
    !getConfig.hideExtraLetters &&
    !getConfig.deleteOnError.includes("hard") &&
    inputIsLongerThanOrEqualToWord &&
    !goingToNextWord &&
    getConfig.mode !== "zen"
  ) {
    // make sure to only check this when really necessary
    // because this check is expensive (causes layout reflows)

    if (wouldActiveWordOverflow(inputValue, data)) {
      return true;
    }
  }

  return false;
}
