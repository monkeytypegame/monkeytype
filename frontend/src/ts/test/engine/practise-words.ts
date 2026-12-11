import * as TestWords from "./test-words";
import { showNoticeNotification } from "../../states/notifications";

import { getConfig } from "../../config/store";
import { setConfig } from "../../config/setters";
import * as CustomText from "./custom-text";
import { createEffectOn } from "../../hooks/effects";
import { createRoot } from "solid-js";
import { Mode } from "@monkeytype/schemas/shared";
import { CustomTextSettings } from "@monkeytype/schemas/results";
import {
  getInputHistory,
  getMissedWords,
  getWordBurstHistory,
} from "@monkeytype/event-log/stats";
import { setCustomTextIndicator } from "../../states/core";
import { getResultData } from "./state";
import * as MissedWordsHistory from "./missed-words-history";

type Before = {
  mode: Mode | null;
  punctuation: boolean | null;
  numbers: boolean | null;
  customText: CustomTextSettings | null;
};

export const before: Before = {
  mode: null,
  punctuation: null,
  numbers: null,
  customText: null,
};

export function init(
  missed: "off" | "words" | "biwords" | "history",
  slow: boolean,
): boolean {
  const eventLog = getResultData()?.eventLog;
  // all-time history needs no finished test, so it can start from the test bar
  if (eventLog === undefined && (missed !== "history" || slow)) return false;
  if (getConfig.mode === "zen") return false;
  let limit;
  if (
    ((missed === "words" || missed === "history") && !slow) ||
    (missed === "off" && slow)
  ) {
    limit = 20;
  } else {
    // (biwords) or (missed-words and slow) or (biwords and slow)
    limit = 10;
  }

  const missedWords =
    missed === "history"
      ? MissedWordsHistory.get()
      : eventLog === undefined
        ? {}
        : getMissedWords(eventLog);

  // missed word, previous word, count
  let sortableMissedWords: [string, number][] = [];
  if (missed === "words" || missed === "history") {
    Object.keys(missedWords).forEach((missedWord) => {
      const missedWordCount = missedWords[missedWord];
      if (missedWordCount !== undefined) {
        sortableMissedWords.push([missedWord, missedWordCount]);
      }
    });
    sortableMissedWords.sort((a, b) => {
      return b[1] - a[1];
    });
    sortableMissedWords = sortableMissedWords.slice(0, limit);
    if (missed === "history") {
      // all-time counts grow without bound; cap repeats per word
      sortableMissedWords = sortableMissedWords.map(([word, count]) => [
        word,
        Math.min(count, 5),
      ]);
    }
  }

  let sortableMissedBiwords: [string, string, number][] = [];
  if (missed === "biwords") {
    for (let i = 0; i < TestWords.words.length; i++) {
      const missedWord = TestWords.words.get(i)?.text;

      if (missedWord === undefined) continue; // won't happen, but ts complains

      const missedWordCount = missedWords[missedWord];
      if (missedWordCount !== undefined) {
        sortableMissedBiwords.push([
          missedWord,
          TestWords.words.get(i - 1)?.text ?? "",
          missedWordCount,
        ]);
      }
    }
    sortableMissedBiwords.sort((a, b) => {
      return b[2] - a[2];
    });
    sortableMissedBiwords = sortableMissedBiwords.slice(0, limit);
  }

  if (
    ((missed === "words" && sortableMissedWords.length === 0) ||
      (missed === "history" && sortableMissedWords.length === 0) ||
      (missed === "biwords" && sortableMissedBiwords.length === 0)) &&
    !slow
  ) {
    showNoticeNotification(
      missed === "history"
        ? "No missed words yet. Finish a few tests first."
        : "You haven't missed any words",
    );
    return false;
  }

  let sortableSlowWords: [string, number][] = [];
  if (slow && eventLog !== undefined) {
    const typedWords = TestWords.words
      .get()
      .slice(0, getInputHistory(eventLog).length - 1)
      .map((word) => word.text);

    const burstHistory = getWordBurstHistory(eventLog);

    sortableSlowWords = typedWords.map((e, i) => [e, burstHistory[i] ?? 0]);
    sortableSlowWords.sort((a, b) => {
      return a[1] - b[1];
    });
    sortableSlowWords = sortableSlowWords.slice(
      0,
      Math.min(limit, Math.round(typedWords.length * 0.2)),
    );
    if (sortableSlowWords.length === 0) {
      showNoticeNotification("Test too short to classify slow words.");
    }
  }

  // console.log(sortableMissedWords);
  // console.log(sortableMissedBiwords);
  // console.log(sortableSlowWords);

  if (
    sortableMissedWords.length === 0 &&
    sortableMissedBiwords.length === 0 &&
    sortableSlowWords.length === 0
  ) {
    showNoticeNotification("Could not start a new custom test");
    return false;
  }

  const newCustomText: string[] = [];
  sortableMissedWords.forEach((missed) => {
    for (let i = 0; i < missed[1]; i++) {
      newCustomText.push(missed[0]);
    }
  });

  sortableMissedBiwords.forEach((missedBiwords) => {
    for (let i = 0; i < missedBiwords[2]; i++) {
      if (missedBiwords[1] !== "") {
        newCustomText.push(`${missedBiwords[1]} ${missedBiwords[0]}`);
      } else {
        newCustomText.push(missedBiwords[0]);
      }
    }
  });

  sortableSlowWords.forEach((slow, index) => {
    for (let i = 0; i < sortableSlowWords.length - index; i++) {
      newCustomText.push(slow[0]);
    }
  });

  const mode = before.mode ?? getConfig.mode;
  const punctuation = before.punctuation ?? getConfig.punctuation;
  const numbers = before.numbers ?? getConfig.numbers;

  let customText = null;
  if (getConfig.mode === "custom") {
    customText = CustomText.getData();
  }

  setConfig("mode", "custom", {
    nosave: true,
  });
  CustomText.setPipeDelimiter(true);
  CustomText.setText(newCustomText);
  CustomText.setLimitMode("section");
  CustomText.setMode("shuffle");
  CustomText.setLimitValue(
    (sortableSlowWords.length +
      sortableMissedWords.length +
      sortableMissedBiwords.length) *
      5,
  );

  setCustomTextIndicator({
    name: missed === "history" ? "missed words" : "practice",
    isLong: false,
  });

  before.mode = mode;
  before.punctuation = punctuation;
  before.numbers = numbers;
  before.customText = customText;

  return true;
}

export function resetBefore(): void {
  before.mode = null;
  before.punctuation = null;
  before.numbers = null;
  before.customText = null;
}

// a mode change leaves practise: no revert on the next restart. Not on custom,
// which practise sets itself (before saving what it reverts to)
createRoot(() => {
  createEffectOn(
    () => getConfig.mode,
    (mode) => {
      if (mode !== "custom") resetBefore();
    },
    { defer: true },
  );
});
