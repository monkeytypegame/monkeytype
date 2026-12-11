import { createSignal } from "solid-js";
import { z } from "zod";
import { LocalStorageWithSchema } from "../../utils/local-storage-with-schema";

// TypoType keeps every valid result in the browser: there is no account system

export const LocalResultSchema = z.object({
  timestamp: z.number(),
  mode: z.string(),
  mode2: z.string(),
  language: z.string(),
  punctuation: z.boolean(),
  numbers: z.boolean(),
  difficulty: z.string(),
  wpm: z.number(),
  rawWpm: z.number(),
  acc: z.number(),
  consistency: z.number(),
  testDuration: z.number(),
  // correct, incorrect, extra, missed
  charStats: z.array(z.number()),
  missedMode: z.boolean(),
});
export type LocalResult = z.infer<typeof LocalResultSchema>;

// newest last; about 250 bytes each, so the cap stays far below the LS quota
export const MAX_RESULTS = 3000;

const resultsLS = new LocalStorageWithSchema({
  key: "localResults",
  schema: z.array(LocalResultSchema),
  fallback: [],
});

const [results, setResults] = createSignal<LocalResult[]>(resultsLS.get());
export { results };

export function add(result: LocalResult): LocalResult[] {
  const next = [...results(), result].slice(-MAX_RESULTS);
  resultsLS.set(next);
  setResults(next);
  return next;
}

export function clear(): void {
  resultsLS.set([]);
  setResults([]);
}

function dayKey(timestamp: number): string {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Days in a row (ending today or yesterday) with at least one test. */
export function currentStreak(list: LocalResult[], now = Date.now()): number {
  const days = new Set(list.map((r) => dayKey(r.timestamp)));
  const day = new Date(now);
  // a streak is still alive until today ends without a test
  if (!days.has(dayKey(day.getTime()))) day.setDate(day.getDate() - 1);
  let streak = 0;
  while (days.has(dayKey(day.getTime()))) {
    streak++;
    day.setDate(day.getDate() - 1);
  }
  return streak;
}

export function longestStreak(list: LocalResult[]): number {
  const days = [...new Set(list.map((r) => dayKey(r.timestamp)))]
    .map((key) => {
      const [y, m, d] = key.split("-").map(Number);
      return new Date(y ?? 0, m ?? 0, d ?? 0).getTime();
    })
    .sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev: number | null = null;
  for (const t of days) {
    // 20-26 h apart counts as consecutive (daylight saving shifts)
    run = prev !== null && t - prev < 26 * 3600 * 1000 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = t;
  }
  return best;
}

export function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** Best result per mode + length, e.g. "time 30" or "words 25". */
export function personalBests(list: LocalResult[]): Map<string, LocalResult> {
  const pbs = new Map<string, LocalResult>();
  for (const r of list) {
    if (r.missedMode || r.mode === "custom" || r.mode === "zen") continue;
    const key = `${r.mode} ${r.mode2}`;
    const pb = pbs.get(key);
    if (pb === undefined || r.wpm > pb.wpm) pbs.set(key, r);
  }
  return pbs;
}

export type GroupStats = {
  key: string;
  count: number;
  avgWpm: number;
  bestWpm: number;
  avgAcc: number;
  avgConsistency: number;
  seconds: number;
};

export function groupStats(
  list: LocalResult[],
  keyOf: (r: LocalResult) => string,
): GroupStats[] {
  const groups = new Map<string, LocalResult[]>();
  for (const r of list) {
    const key = keyOf(r);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.entries()]
    .map(([key, rs]) => ({
      key,
      count: rs.length,
      avgWpm: average(rs.map((r) => r.wpm)),
      bestWpm: Math.max(...rs.map((r) => r.wpm)),
      avgAcc: average(rs.map((r) => r.acc)),
      avgConsistency: average(rs.map((r) => r.consistency)),
      seconds: rs.reduce((a, r) => a + r.testDuration, 0),
    }))
    .sort((a, b) => b.count - a.count);
}
