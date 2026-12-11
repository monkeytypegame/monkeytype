import { createSignal } from "solid-js";
import { z } from "zod";
import type { EventLog } from "@monkeytype/schemas/event-log";
import { LocalStorageWithSchema } from "../../utils/local-storage-with-schema";

// letter -> [times typed, times mistyped], across all tests (issue #44)
const LetterStatsSchema = z.record(
  z.string(),
  z.tuple([z.number(), z.number()]),
);
export type LetterStats = z.infer<typeof LetterStatsSchema>;

const statsLS = new LocalStorageWithSchema({
  key: "letterStats",
  schema: LetterStatsSchema,
  fallback: {},
});

const [stats, setStats] = createSignal<LetterStats>(statsLS.get());
export { stats };

/** Every typed key counts, so a typo fixed with backspace still counts. */
export function fromEventLog(eventLog: EventLog): LetterStats {
  const out: LetterStats = {};
  for (const event of eventLog.events) {
    if (event.type !== "input") continue;
    const data = event.data;
    if (data.inputType !== "insertText" || data.automatic === true) continue;
    if (data.inputStopped === true || data.commitsWord === true) continue;
    const expected =
      eventLog.context.targetWords[data.wordIndex]?.[data.charIndex];
    if (expected === undefined || expected === " " || expected === "\n") {
      continue;
    }
    const letter = expected.toLowerCase();
    const entry = out[letter] ?? [0, 0];
    entry[0]++;
    if (!data.correct) entry[1]++;
    out[letter] = entry;
  }
  return out;
}

export function merge(a: LetterStats, b: LetterStats): LetterStats {
  const out: LetterStats = { ...a };
  for (const [letter, [hits, misses]] of Object.entries(b)) {
    const prev = out[letter] ?? [0, 0];
    out[letter] = [prev[0] + hits, prev[1] + misses];
  }
  return out;
}

export function add(eventLog: EventLog): void {
  const next = merge(stats(), fromEventLog(eventLog));
  statsLS.set(next);
  setStats(next);
}

export function clear(): void {
  statsLS.set({});
  setStats({});
}

export function errorRate(entry: [number, number] | undefined): number {
  if (entry === undefined || entry[0] === 0) return 0;
  return entry[1] / entry[0];
}

/** Letters with the highest error rate, ignoring ones typed too rarely. */
export function weakLetters(
  all: LetterStats,
  count = 5,
  minTyped = 20,
): string[] {
  return Object.entries(all)
    .filter(
      ([letter, [hits, misses]]) =>
        hits >= minTyped && misses > 0 && /\p{L}/u.test(letter),
    )
    .sort((a, b) => errorRate(b[1]) - errorRate(a[1]))
    .slice(0, count)
    .map(([letter]) => letter);
}

/** Words that contain the most weak letters, most useful first. */
export function wordsForLetters(
  words: string[],
  letters: string[],
  count = 50,
): string[] {
  const unique = [...new Set(words)];
  return unique
    .map((w) => ({
      w,
      score: letters.reduce(
        (n, letter) => n + w.toLowerCase().split(letter).length - 1,
        0,
      ),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map((x) => x.w);
}
