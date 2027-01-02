import { UTCDateMini } from "@date-fns/utc/date/mini";
import {
  addDays,
  differenceInDays,
  isBefore,
  isSameDay,
  startOfDay,
} from "date-fns";
import { TestActivity } from "@monkeytype/schemas/users";
import { createMemo, createRoot, createSignal } from "solid-js";

import Ape from "../ape";
import { createEffectOn } from "../hooks/effects";
import { getUserData } from "../queries/user";
import { hideLoaderBar, showLoaderBar } from "./loader-bar";
import { DeepReadonly } from "../utils/types";
import { showErrorNotification } from "./notifications";

/** Tests on one UTC day; `date` is the start of that day in UTC. */
export type TestActivityDay = {
  date: Date;
  tests: number;
};

// --- State ---

/**
 * The signed-in user's activity: sorted by date, one entry per day the server
 * has data for. Seeded from the user query, past years merged in on demand.
 */
export const [getTestActivity, setTestActivity] = createSignal<
  TestActivityDay[] | undefined
>(undefined);

// past years are downloaded once per seed
let allYearsLoaded = false;

/** Replaces the activity with the user's. */
export function initTestActivity(activity: DeepReadonly<TestActivity>): void {
  allYearsLoaded = false;
  setTestActivity(toTestActivityDays(activity));
}

export function clearTestActivity(): void {
  allYearsLoaded = false;
  setTestActivity(undefined);
}

/** Counts a test finished at `timestamp`; no-op without activity. */
export function incrementTestActivity(timestamp: number | Date): void {
  const days = getTestActivity();
  if (days === undefined) return;

  const date = startOfDay(new UTCDateMini(timestamp));
  const last = days[days.length - 1];

  if (last !== undefined && isSameDay(date, last.date)) {
    setTestActivity([
      ...days.slice(0, -1),
      { date: last.date, tests: last.tests + 1 },
    ]);
    return;
  }
  if (last !== undefined && isBefore(date, last.date)) {
    throw new Error("cannot alter data in the past.");
  }

  const added: TestActivityDay[] = [];
  if (last !== undefined) {
    const missedDays = differenceInDays(date, last.date) - 1;
    for (let i = 1; i <= missedDays; i++) {
      added.push({ date: addDays(last.date, i), tests: 0 });
    }
  }
  added.push({ date, tests: 1 });
  setTestActivity([...days, ...added]);
}

/**
 * Downloads the past years (premium) once and merges them into the activity.
 * The current year comes from the user. Returns false if the download failed.
 */
export async function loadAllYearsTestActivity(): Promise<boolean> {
  if (allYearsLoaded) return true;
  if (getTestActivity() === undefined) return false;

  showLoaderBar();
  const response = await Ape.users.getTestActivity();
  hideLoaderBar();
  if (response.status !== 200) {
    showErrorNotification("Error getting test activities", { response });
    return false;
  }

  // the user may have signed out meanwhile
  const days = getTestActivity();
  if (days === undefined) return false;

  const currentYear = getCurrentYear();
  const byDay = new Map<number, TestActivityDay>();
  for (const year in response.body.data) {
    if (parseInt(year) === currentYear) continue;
    const testsByDays = response.body.data[year] ?? [];
    const start = new UTCDateMini(Date.UTC(parseInt(year), 0, 1));
    testsByDays.forEach((tests, i) => {
      const date = addDays(start, i);
      byDay.set(date.valueOf(), { date, tests: tests ?? 0 });
    });
  }
  // the user's days have this session's tests
  for (const day of days) byDay.set(day.date.valueOf(), day);

  allYearsLoaded = true;
  setTestActivity([...byDay.values()].sort((a, b) => +a.date - +b.date));
  return true;
}

// Seeds the activity from the user query: on load, on sign out. The state
// keeps its own copy as this session's tests and the past years are added
// here only; the user query keeps the activity as downloaded. Reseeds (and
// drops this session's tests) whenever the query's `testActivity` changes, so
// writes to the user query must leave it untouched.
createRoot(() => {
  const userActivity = createMemo(() => getUserData()?.testActivity);
  createEffectOn(userActivity, (activity) => {
    if (activity === undefined) {
      clearTestActivity();
    } else {
      initTestActivity(activity);
    }
  });
});

// --- Helpers ---

/** The current year in UTC, the timezone of the activity days. */
export function getCurrentYear(): number {
  return new UTCDateMini().getFullYear();
}

/** Days of `testsByDays`, the last one on the UTC day of `lastDay`. */
export function toTestActivityDays({
  testsByDays,
  lastDay,
}: DeepReadonly<TestActivity>): TestActivityDay[] {
  const end = startOfDay(new UTCDateMini(lastDay));
  return testsByDays.map((tests, i) => ({
    date: addDays(end, i - testsByDays.length + 1),
    tests: tests ?? 0,
  }));
}
