import { Language } from "@monkeytype/schemas/languages";
import {
  WEAKSPOT_MAX_CHARS,
  WeakspotLanguageScores,
} from "@monkeytype/schemas/users";

import { getUserId } from "../auth/state";
import { getConfig } from "../config/store";
import { getUserData, saveWeakspotScores } from "../queries/user";
import { getLiveCachedMsSinceLastInputEvent } from "./engine/events/live-cache";
import { Wordset } from "./wordset";

// Changes how quickly it 'learns' scores - very roughly the score for a char
// is based on last perCharCount occurrences. Make it smaller to adjust faster.
const perCharCount = 50;

// Choose the highest scoring word from this many random words. Higher values
// will choose words with more weak letters on average.
const wordSamples = 20;

// Score penatly (in milliseconds) for getting a letter wrong.
const incorrectPenalty = 5000;

// A letter needs this many samples before it is shown as a weak letter.
const minCountForStats = 3;

class Score {
  public average: number;
  public count: number;
  constructor(average = 0.0, count = 0) {
    this.average = average;
    this.count = count;
  }

  update(score: number): void {
    if (this.count < perCharCount) {
      this.count++;
    }
    const adjustRate = 1.0 / this.count;
    // Keep an exponential moving average of the score over time.
    this.average = score * adjustRate + this.average * (1 - adjustRate);
  }
}

type LanguageScores = Map<string, Score>;

// The scores belong to one user: the signed in user (saved in their account
// data), or nobody while signed out (kept for this session only). When the
// user changes, the scores are dropped, so no one sees another user's scores.
let owner: string | null = null;
let byLanguage = new Map<Language, LanguageScores>();
// languages whose saved scores were merged in from the user's account data
let loadedFromAccount = new Set<Language>();
// averages when the current test started, to show what changed
let snapshot: { language: Language; averages: Map<string, number> } | null =
  null;

function syncOwner(): void {
  const uid = getUserId();
  if (uid === owner) return;
  owner = uid;
  byLanguage = new Map();
  loadedFromAccount = new Set();
  snapshot = null;
}

function getScores(language: Language): LanguageScores {
  syncOwner();
  let scores = byLanguage.get(language);
  if (scores === undefined) {
    scores = new Map();
    byLanguage.set(language, scores);
  }

  if (owner !== null && !loadedFromAccount.has(language)) {
    const userData = getUserData();
    // the user data loads after sign in: until then, keep what was typed
    if (userData?.uid === owner) {
      loadedFromAccount.add(language);
      for (const [char, average, count] of userData.weakspot?.[language] ??
        []) {
        if (!scores.has(char)) scores.set(char, new Score(average, count));
      }
    }
  }
  return scores;
}

export function updateScore(char: string, isCorrect: boolean): void {
  const spacing = getLiveCachedMsSinceLastInputEvent();
  if (spacing === null) {
    return;
  }
  let score = spacing;
  if (!isCorrect) {
    score += incorrectPenalty;
  }
  const scores = getScores(getConfig.language);
  let charScore = scores.get(char);
  if (charScore === undefined) {
    charScore = new Score();
    scores.set(char, charScore);
  }
  charScore.update(score);
}

function score(word: string, scores: LanguageScores): number {
  let total = 0.0;
  let numChars = 0;
  for (const c of word) {
    const charScore = scores.get(c);
    if (charScore !== undefined) {
      total += charScore.average;
      numChars++;
    }
  }
  return numChars === 0 ? 0.0 : total / numChars;
}

export function getWord(wordset: Wordset): string {
  const scores = getScores(getConfig.language);
  let highScore;
  let randomWord = "";
  for (let i = 0; i < wordSamples; i++) {
    const newWord = wordset.randomWord("normal");
    const newScore = score(newWord, scores);
    if (i === 0 || highScore === undefined || newScore > highScore) {
      randomWord = newWord;
      highScore = newScore;
    }
  }
  return randomWord;
}

/**
 * A language's scores in the shape the account data stores: single
 * characters only, most samples first, at most `WEAKSPOT_MAX_CHARS`.
 */
function serializeScores(language: Language): WeakspotLanguageScores {
  return [...getScores(language).entries()]
    .filter(
      ([char, s]) =>
        char.length === 1 && s.count > 0 && Number.isFinite(s.average),
    )
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, WEAKSPOT_MAX_CHARS)
    .map(([char, s]) => [char, Math.round(s.average), s.count]);
}

/**
 * Saves the current language's scores in the signed in user's account data.
 * Called after every completed test, whether or not weakspot is on. Nothing
 * is saved while signed out, or before the saved scores were loaded (that
 * would overwrite them).
 */
export async function saveScores(): Promise<void> {
  const language = getConfig.language;
  const scores = serializeScores(language);
  if (owner === null || !loadedFromAccount.has(language)) return;
  await saveWeakspotScores(language, scores);
}

/** Remembers the current averages, so the result can show what changed. */
export function snapshotScores(): void {
  const language = getConfig.language;
  const averages = new Map<string, number>();
  for (const [char, s] of getScores(language)) averages.set(char, s.average);
  snapshot = { language, averages };
}

export type WeakLetter = {
  char: string;
  /** average ms between keystrokes, plus the error penalty */
  average: number;
  count: number;
  /** ms faster (positive) or slower (negative) than when the test started */
  change: number | null;
};

/**
 * The weakest letters, slowest first: whitespace left out, and letters with
 * fewer than a few samples.
 */
export function rankWeakLetters(
  scores: readonly (readonly [string, number, number])[],
  limit: number,
): WeakLetter[] {
  return scores
    .filter(
      ([char, , count]) => char.trim() !== "" && count >= minCountForStats,
    )
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([char, average, count]) => ({ char, average, count, change: null }));
}

/** The current language's weakest letters, with what changed this test. */
export function getWeakestLetters(limit: number): WeakLetter[] {
  const language = getConfig.language;
  const ranked = rankWeakLetters(serializeScores(language), limit);
  if (snapshot?.language !== language) return ranked;
  const before = snapshot.averages;
  return ranked.map((letter) => {
    const previous = before.get(letter.char);
    return {
      ...letter,
      change:
        previous === undefined ? null : Math.round(previous - letter.average),
    };
  });
}

export const __testing = {
  serializeScores,
  reset: (): void => {
    owner = null;
    byLanguage = new Map();
    loadedFromAccount = new Set();
    snapshot = null;
  },
};
