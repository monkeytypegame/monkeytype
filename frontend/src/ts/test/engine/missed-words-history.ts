import { z } from "zod";
import { LocalStorageWithSchema } from "../../utils/local-storage-with-schema";

// word -> times missed, summed over every saved test (issue #44)
const MissedWordsHistorySchema = z.record(z.string(), z.number().int().min(0));
type MissedWordsHistory = z.infer<typeof MissedWordsHistorySchema>;

// keeps localStorage small: only the most-missed words survive
export const MAX_WORDS = 500;

const historyLS = new LocalStorageWithSchema({
  key: "missedWordsHistory",
  schema: MissedWordsHistorySchema,
  fallback: {},
});

export function merge(
  history: MissedWordsHistory,
  missed: Record<string, number>,
): MissedWordsHistory {
  const merged = { ...history };
  for (const [word, count] of Object.entries(missed)) {
    merged[word] = (merged[word] ?? 0) + count;
  }
  const kept = Object.entries(merged)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_WORDS);
  return Object.fromEntries(kept);
}

export function add(missed: Record<string, number>): void {
  if (Object.keys(missed).length === 0) return;
  historyLS.set(merge(historyLS.get(), missed));
}

export function get(): MissedWordsHistory {
  return historyLS.get();
}
