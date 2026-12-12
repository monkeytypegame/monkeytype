import { createSignal } from "solid-js";

import { getConfig } from "../config/store";
import { createWordsRender } from "../states/words-render";
import {
  setIsDirectionReversed,
  setIsLanguageRightToLeft,
  setIsRepeated,
  setSpectatorFunboxes,
} from "../states/test";
import * as CustomText from "../test/engine/custom-text";
import { isFunboxActiveWithProperty } from "../test/engine/funbox/active";
import { takeTestSettings } from "../test/engine/test-settings";
import { toWord } from "../test/engine/test-words";
import * as WordsGenerator from "../test/engine/words-generator";
import * as JSONData from "../utils/json-data";
import * as Random from "../utils/random";
import { tryCatch } from "@monkeytype/util/trycatch";

/**
 * The race's words for lobby spectators. They aren't sent: like the racers,
 * the spectator generates them from the room's seed and config, so they match
 * as long as nothing else draws from the seeded random in between.
 */
export const spectatorWordsRender = createWordsRender();

// the race's generated words, the source of a re-render
let words: ReturnType<typeof toWord>[] = [];
// bumped per race: generation for an older race stops
let race = 0;
// generation runs one at a time, in order (the seeded random)
let queue: Promise<void> = Promise.resolve();
// how many words to keep ahead of the followed word, like the test's
const WORDS_AHEAD = 100;

const [areSpectatorWordsReady, setSpectatorWordsReady] = createSignal(false);
export { areSpectatorWordsReady };

// the word the spectator's Words follows
let followedWordIndex = 0;

function enqueue(task: () => Promise<void>): void {
  queue = queue.then(task).catch((e: unknown) => console.error(e));
}

/** Generates the first words of the race that starts with `seed`. */
export function startSpectating(seed: number): void {
  const current = ++race;
  const isCurrent = (): boolean => current === race;
  words = [];
  followedWordIndex = 0;
  setSpectatorWordsReady(false);
  spectatorWordsRender.reset();

  enqueue(async () => {
    const { data: language, error } = await tryCatch(
      JSONData.getLanguage(getConfig.language),
    );
    if (!isCurrent()) return;
    if (error !== null || language === undefined) {
      console.error("Spectating: failed to load language", error);
      return;
    }

    // as the test's init does
    setIsLanguageRightToLeft(language.rightToLeft ?? false);
    setIsDirectionReversed(isFunboxActiveWithProperty("reverseDirection"));
    setSpectatorFunboxes([...getConfig.funbox]);
    takeTestSettings(CustomText.getData());
    setIsRepeated(false);
    Random.setSeed(seed.toString());

    const gen = await WordsGenerator.generateWords(language, isCurrent);
    if (!isCurrent()) return;
    words = gen.words.map((word, i) =>
      toWord(word, gen.sectionIndexes[i] as number),
    );
    spectatorWordsRender.replaceWords(words, { activeWordIndex: 0 });
    setSpectatorWordsReady(true);
  });
}

/** The race is over or left: drops its words. */
export function stopSpectating(): void {
  race++;
  setSpectatorFunboxes([]);
  words = [];
  followedWordIndex = 0;
  setSpectatorWordsReady(false);
  spectatorWordsRender.reset();
}

/** Generates words (in order, as the racers do) until `count` exist. */
function generateUpTo(count: number): void {
  const current = race;
  const isCurrent = (): boolean => current === race;
  enqueue(async () => {
    while (
      isCurrent() &&
      words.length > 0 &&
      words.length < count &&
      !WordsGenerator.areAllWordsGenerated(words.length)
    ) {
      const next = await WordsGenerator.getNextWord(
        words.length,
        WORDS_AHEAD,
        words.at(-1)?.text ?? "",
        words.at(-2)?.text,
        isCurrent,
      );
      if (!isCurrent()) return;
      const word = toWord(next.word, next.sectionIndex);
      words.push(word);
      spectatorWordsRender.appendRenderedWord(word);
    }
  });
}

/**
 * The spectator's Words follows word `index`. Going back to a word still
 * rendered (a backspace) steps back, as the test page does. Further back (the
 * leader finished, the next one is behind) lays the words out again and jumps
 * to it: lines above the old word were already removed.
 */
export function followWord(leaderWordIndex: number): void {
  generateUpTo(leaderWordIndex + WORDS_AHEAD + 1);
  if (words.length === 0) return;
  // not generated yet: the next progress update gets there
  const index = Math.min(leaderWordIndex, words.length - 1);
  if (index === followedWordIndex) return;
  if (index > followedWordIndex) {
    spectatorWordsRender.setActiveWord(index, "forward");
  } else if (spectatorWordsRender.isWordRendered(index)) {
    spectatorWordsRender.setActiveWord(index, "back");
  } else {
    // replaceWords must run outside an effect: it measures right away
    queueMicrotask(() => {
      spectatorWordsRender.replaceWords(words, { activeWordIndex: 0 });
      spectatorWordsRender.setActiveWord(index, "forward");
    });
  }
  followedWordIndex = index;
}
