import type { EventLog } from "@monkeytype/schemas/event-log";
import { median } from "@monkeytype/util/numbers";

export type NgramTiming = {
  /** the characters as typed, spaces included */
  ngram: string;
  count: number;
  /** first to last character, in ms: n - 1 keystroke gaps */
  medianMs: number;
  /** the median as a typing speed: 5 characters a word */
  wpm: number;
};

/**
 * How long each sequence of `n` characters took to type, from the first
 * character's input to the last's. Only unbroken runs of correct, typed
 * (not automatic) single character inserts count: a delete, a wrong or
 * automatic insert, or a composed multi character insert ends the run, so a
 * corrected typo never shows up as a slow n-gram. Sorted most frequent first,
 * then fastest.
 */
export function getNgramTimings(eventLog: EventLog, n: number): NgramTiming[] {
  if (n < 2) throw new Error("n-grams need at least 2 characters");

  const durations = new Map<string, number[]>();
  let run: { char: string; testMs: number }[] = [];

  for (const event of eventLog.events) {
    if (event.type !== "input") continue;
    const { data } = event;
    if (
      !("data" in data) ||
      data.automatic === true ||
      !data.correct ||
      data.data.length !== 1
    ) {
      run = [];
      continue;
    }

    run.push({ char: data.data, testMs: event.testMs });
    if (run.length > n) run.shift();
    if (run.length < n) continue;

    const first = run[0] as { testMs: number };
    const last = run[n - 1] as { testMs: number };
    const ngram = run.map((c) => c.char).join("");
    const list = durations.get(ngram) ?? [];
    list.push(last.testMs - first.testMs);
    durations.set(ngram, list);
  }

  return [...durations.entries()]
    .map(([ngram, list]) => {
      const medianMs = median(list);
      return {
        ngram,
        count: list.length,
        medianMs,
        wpm: medianMs > 0 ? (12000 * (n - 1)) / medianMs : 0,
      };
    })
    .sort((a, b) => b.count - a.count || a.medianMs - b.medianMs);
}
