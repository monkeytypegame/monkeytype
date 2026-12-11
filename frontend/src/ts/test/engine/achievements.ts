import { createSignal } from "solid-js";
import { z } from "zod";
import { LocalStorageWithSchema } from "../../utils/local-storage-with-schema";
import { currentStreak, LocalResult } from "./local-results";

// badges unlocked from the local results history (issue #64)

export type Achievement = {
  id: string;
  name: string;
  description: string;
  icon: string;
  // results include the one just finished, newest last
  check: (results: LocalResult[]) => boolean;
};

const last = (rs: LocalResult[]): LocalResult | undefined => rs[rs.length - 1];
const anyWpm = (wpm: number) => (rs: LocalResult[]) =>
  rs.some((r) => r.wpm >= wpm);
const testCount = (n: number) => (rs: LocalResult[]) => rs.length >= n;
const streak = (n: number) => (rs: LocalResult[]) => currentStreak(rs) >= n;
const hoursTyped = (h: number) => (rs: LocalResult[]) =>
  rs.reduce((a, r) => a + r.testDuration, 0) >= h * 3600;

export const ACHIEVEMENTS: Achievement[] = [
  {
    id: "first-test",
    name: "First steps",
    description: "Finish your first test",
    icon: "fa-shoe-prints",
    check: testCount(1),
  },
  {
    id: "tests-100",
    name: "Regular",
    description: "Finish 100 tests",
    icon: "fa-redo",
    check: testCount(100),
  },
  {
    id: "tests-1000",
    name: "Dedicated",
    description: "Finish 1,000 tests",
    icon: "fa-medal",
    check: testCount(1000),
  },
  {
    id: "wpm-40",
    name: "Warming up",
    description: "Reach 40 wpm",
    icon: "fa-walking",
    check: anyWpm(40),
  },
  {
    id: "wpm-60",
    name: "Quick fingers",
    description: "Reach 60 wpm",
    icon: "fa-running",
    check: anyWpm(60),
  },
  {
    id: "wpm-80",
    name: "Fast",
    description: "Reach 80 wpm",
    icon: "fa-bolt",
    check: anyWpm(80),
  },
  {
    id: "wpm-100",
    name: "Triple digits",
    description: "Reach 100 wpm",
    icon: "fa-rocket",
    check: anyWpm(100),
  },
  {
    id: "wpm-150",
    name: "Blur",
    description: "Reach 150 wpm",
    icon: "fa-meteor",
    check: anyWpm(150),
  },
  {
    id: "perfect",
    name: "Flawless",
    description: "100% accuracy in a test of 25+ words or 30+ seconds",
    icon: "fa-gem",
    check: (rs) => {
      const r = last(rs);
      if (r === undefined || r.acc < 100) return false;
      return r.testDuration >= 30 || (r.charStats[0] ?? 0) >= 120;
    },
  },
  {
    id: "streak-3",
    name: "Habit",
    description: "Type 3 days in a row",
    icon: "fa-fire",
    check: streak(3),
  },
  {
    id: "streak-7",
    name: "On fire",
    description: "Type 7 days in a row",
    icon: "fa-fire-alt",
    check: streak(7),
  },
  {
    id: "streak-30",
    name: "Unstoppable",
    description: "Type 30 days in a row",
    icon: "fa-calendar-check",
    check: streak(30),
  },
  {
    id: "hour",
    name: "Hour of power",
    description: "Type for 1 hour in total",
    icon: "fa-hourglass-half",
    check: hoursTyped(1),
  },
  {
    id: "hours-10",
    name: "Marathon",
    description: "Type for 10 hours in total",
    icon: "fa-hourglass-end",
    check: hoursTyped(10),
  },
  {
    id: "missed-10",
    name: "Facing your typos",
    description: "Finish 10 tests in missed mode",
    icon: "fa-crosshairs",
    check: (rs) => rs.filter((r) => r.missedMode).length >= 10,
  },
  {
    id: "polyglot",
    name: "Polyglot",
    description: "Finish tests in 3 languages",
    icon: "fa-globe",
    check: (rs) => new Set(rs.map((r) => r.language)).size >= 3,
  },
  {
    id: "steady",
    name: "Metronome",
    description: "Reach 85% consistency",
    icon: "fa-wave-square",
    check: (rs) => rs.some((r) => r.consistency >= 85),
  },
];

const unlockedLS = new LocalStorageWithSchema({
  key: "achievements",
  schema: z.record(z.string(), z.number()),
  fallback: {},
});

const [unlocked, setUnlocked] = createSignal<Record<string, number>>(
  unlockedLS.get(),
);
export { unlocked };

/** Unlocks what the results now earn; returns only the new ones. */
export function check(results: LocalResult[], now = Date.now()): Achievement[] {
  const have = unlocked();
  const fresh = ACHIEVEMENTS.filter(
    (a) => have[a.id] === undefined && a.check(results),
  );
  if (fresh.length === 0) return [];
  const next = { ...have };
  for (const a of fresh) next[a.id] = now;
  unlockedLS.set(next);
  setUnlocked(next);
  return fresh;
}
