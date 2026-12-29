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
import { sleep } from "../utils/misc";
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
// far behind (joined a long race): this many words at a time, then a pause
// for the page to render, so catching up never freezes it
const CATCH_UP_CHUNK = 100;
const CATCH_UP_PAUSE_MS = 16;
// laying out every word again takes long in a long race
const RELAYOUT_INTERVAL_MS = 5000;

const [areSpectatorWordsReady, setSpectatorWordsReady] = createSignal(false);
export { areSpectatorWordsReady };

// the word the spectator's Words follows
let followedWordIndex = 0;
// the word it should follow: ahead of it while words are being generated
let targetWordIndex = 0;
// how many words should exist
let wantedCount = 0;
// the race whose words are being generated up to wantedCount
let generatingRace: number | undefined;
let lastRelayoutAt = -Infinity;

function resetFollowing(): void {
  words = [];
  followedWordIndex = 0;
  targetWordIndex = 0;
  wantedCount = 0;
  lastRelayoutAt = -Infinity;
}

function enqueue(task: () => Promise<void>): void {
  queue = queue.then(task).catch((e: unknown) => console.error(e));
}

/** Generates the first words of the race that starts with `seed`. */
export function startSpectating(seed: number): void {
  const current = ++race;
  const isCurrent = (): boolean => current === race;
  resetFollowing();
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
  resetFollowing();
  setSpectatorWordsReady(false);
  spectatorWordsRender.reset();
}

/** Generates words (in order, as the racers do) until `count` exist. */
function generateUpTo(count: number): void {
  wantedCount = Math.max(wantedCount, count);
  // already on it: it picks up the new count
  if (generatingRace === race) return;
  const current = race;
  const isCurrent = (): boolean => current === race;
  generatingRace = current;
  enqueue(async () => {
    try {
      let generated = 0;
      while (
        isCurrent() &&
        words.length > 0 &&
        words.length < wantedCount &&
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

        generated++;
        if (generated % CATCH_UP_CHUNK === 0) {
          // moving along removes the lines behind: few stay in the page
          showTargetWord();
          await sleep(CATCH_UP_PAUSE_MS);
        }
      }
      if (isCurrent()) showTargetWord();
    } finally {
      if (generatingRace === current) generatingRace = undefined;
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
  targetWordIndex = leaderWordIndex;
  generateUpTo(leaderWordIndex + WORDS_AHEAD + 1);
  showTargetWord();
}

function showTargetWord(): void {
  if (words.length === 0) return;
  // not generated yet: the generation moves on to it
  const index = Math.min(targetWordIndex, words.length - 1);
  if (index === followedWordIndex) return;
  if (index > followedWordIndex) {
    spectatorWordsRender.setActiveWord(index, "forward");
  } else if (spectatorWordsRender.isWordRendered(index)) {
    spectatorWordsRender.setActiveWord(index, "back");
  } else {
    // too soon after the last one: a later progress update gets there
    if (performance.now() - lastRelayoutAt < RELAYOUT_INTERVAL_MS) return;
    lastRelayoutAt = performance.now();
    // replaceWords must run outside an effect: it measures right away
    queueMicrotask(() => {
      spectatorWordsRender.replaceWords(words, { activeWordIndex: 0 });
      spectatorWordsRender.setActiveWord(index, "forward");
    });
  }
  followedWordIndex = index;
}
