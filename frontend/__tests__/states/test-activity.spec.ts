import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  clearTestActivity,
  getTestActivity,
  incrementTestActivity,
  initTestActivity,
  loadAllYearsTestActivity,
} from "../../src/ts/states/test-activity";
import { getActivityWindow } from "../../src/ts/components/pages/profile/ActivityCalendar";
import Ape from "../../src/ts/ape";
import { __testing } from "../../src/ts/queries/user";
import { getDefaultUserData } from "../../src/ts/constants/user-data";
import * as Dates from "date-fns";
import { UTCDateMini } from "@date-fns/utc/date/mini";

describe("test-activity.ts", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    clearTestActivity();
  });
  describe("incrementTestActivity", () => {
    it("increments on lastDay", () => {
      //GIVEN
      const lastDate = getDate("2024-04-10");
      vi.setSystemTime(getDate("2024-04-30"));
      initTestActivity(activity([1, 2, 3], lastDate));

      //WHEN
      incrementTestActivity(lastDate);

      //THEN
      expect(getTestActivity()).toEqual([
        { date: getDate("2024-04-08"), tests: 1 },
        { date: getDate("2024-04-09"), tests: 2 },
        { date: getDate("2024-04-10"), tests: 4 },
      ]);
    });
    it("increments later on lastDay (utc)", () => {
      //GIVEN
      initTestActivity(activity([1], getDate("2024-04-10")));

      //WHEN
      incrementTestActivity(new Date("2024-04-10T23:59:59Z"));

      //THEN
      expect(getTestActivity()).toEqual([
        { date: getDate("2024-04-10"), tests: 2 },
      ]);
    });
    it("increments after lastDay", () => {
      //GIVEN
      const lastDate = getDate("2024-04-10");
      vi.setSystemTime(getDate("2024-04-10"));
      initTestActivity(activity([1, 2, 3], lastDate));

      //WHEN
      vi.setSystemTime(getDate("2024-04-12"));
      incrementTestActivity(getDate("2024-04-12"));

      //THEN
      expect(getTestActivity()).toEqual([
        { date: getDate("2024-04-08"), tests: 1 },
        { date: getDate("2024-04-09"), tests: 2 },
        { date: getDate("2024-04-10"), tests: 3 },
        { date: getDate("2024-04-11"), tests: 0 },
        { date: getDate("2024-04-12"), tests: 1 },
      ]);

      //WHEN
      incrementTestActivity(getDate("2024-04-12"));

      //THEN
      expect(getTestActivity()).toEqual([
        { date: getDate("2024-04-08"), tests: 1 },
        { date: getDate("2024-04-09"), tests: 2 },
        { date: getDate("2024-04-10"), tests: 3 },
        { date: getDate("2024-04-11"), tests: 0 },
        { date: getDate("2024-04-12"), tests: 2 },
      ]);
    });

    it("increments after two months", () => {
      //GIVEN
      vi.setSystemTime(getDate("2024-04-10"));
      initTestActivity(activity([1, 2, 3], getDate("2024-04-10")));

      //WHEN
      vi.setSystemTime(getDate("2024-06-12"));
      incrementTestActivity(getDate("2024-06-12"));

      //THEN
      const days = getTestActivity() ?? [];
      expect(days).toHaveLength(66); // 2024-04-08..2024-06-12
      expect(days.slice(0, 3)).toEqual([
        { date: getDate("2024-04-08"), tests: 1 },
        { date: getDate("2024-04-09"), tests: 2 },
        { date: getDate("2024-04-10"), tests: 3 },
      ]);
      expect(days[3]?.tests).toEqual(0);
      expect(days[64]?.tests).toEqual(0);
      expect(days[65]).toEqual({ date: getDate("2024-06-12"), tests: 1 });
    });
    it("increments in new year", () => {
      //GIVEN
      vi.setSystemTime(getDate("2024-12-24"));
      initTestActivity(
        activity(getData("2023-12-20", "2024-12-24"), getDate("2024-12-24")),
      );

      //WHEN
      vi.setSystemTime(getDate("2025-01-02"));
      incrementTestActivity(getDate("2025-01-02"));

      //THEN
      const days = getTestActivity() ?? [];
      expect(
        days.find((it) => it.date.valueOf() === getDate("2024-12-24").valueOf())
          ?.tests,
      ).toEqual(359);
      expect(days.slice(-3)).toEqual([
        { date: getDate("2024-12-31"), tests: 0 },
        { date: getDate("2025-01-01"), tests: 0 },
        { date: getDate("2025-01-02"), tests: 1 },
      ]);
    });
    it("fails increment in the past", () => {
      //GIVEN
      initTestActivity(activity([1, 2, 3], getDate("2024-04-10")));

      //WHEN
      expect(() => incrementTestActivity(getDate("2024-04-09"))).toThrow(
        new Error("cannot alter data in the past."),
      );
    });
    it("does nothing without activity", () => {
      incrementTestActivity(getDate("2024-04-09"));
      expect(getTestActivity()).toBeUndefined();
    });
  });
  describe("user query", () => {
    it("seeds from the user and clears on sign out", async () => {
      vi.useRealTimers();
      __testing.setUser({
        ...getDefaultUserData(),
        testActivity: {
          testsByDays: [1, null, 3],
          lastDay: Date.UTC(2024, 3, 10),
        },
      });

      await vi.waitFor(() =>
        expect(getTestActivity()).toEqual([
          { date: getDate("2024-04-08"), tests: 1 },
          { date: getDate("2024-04-09"), tests: 0 },
          { date: getDate("2024-04-10"), tests: 3 },
        ]),
      );

      __testing.setUser(undefined);
      await vi.waitFor(() => expect(getTestActivity()).toBeUndefined());
    });
  });
  describe("loadAllYearsTestActivity", () => {
    it("merges past years (utc), keeps the user's days and loads once", async () => {
      //GIVEN
      vi.setSystemTime(getDate("2024-01-03"));
      initTestActivity(activity([7, 8, 1, 2], getDate("2024-01-02")));
      const getTestActivityMock = vi
        .spyOn(Ape.users, "getTestActivity")
        .mockResolvedValue({
          status: 200,
          body: {
            message: "ok",
            data: {
              "2022": [5, null, 6],
              "2023": [1, 2],
              "2024": [99, 99],
            },
          },
        } as never);

      //WHEN
      await expect(loadAllYearsTestActivity()).resolves.toEqual(true);
      await loadAllYearsTestActivity();

      //THEN
      expect(getTestActivityMock).toHaveBeenCalledOnce();
      const days = getTestActivity() ?? [];
      expect(days.slice(0, 3)).toEqual([
        { date: getDate("2022-01-01"), tests: 5 },
        { date: getDate("2022-01-02"), tests: 0 },
        { date: getDate("2022-01-03"), tests: 6 },
      ]);
      expect(days.slice(3, 5)).toEqual([
        { date: getDate("2023-01-01"), tests: 1 },
        { date: getDate("2023-01-02"), tests: 2 },
      ]);
      expect(days.slice(-4)).toEqual([
        { date: getDate("2023-12-30"), tests: 7 },
        { date: getDate("2023-12-31"), tests: 8 },
        { date: getDate("2024-01-01"), tests: 1 },
        { date: getDate("2024-01-02"), tests: 2 },
      ]);

      // the merged years get windows, the missing ones don't
      expect(getActivityWindow(days, 2022, 0)).not.toBeUndefined();
      expect(getActivityWindow(days, 2021, 0)).toBeUndefined();
    });
    it("loads again after a failure", async () => {
      initTestActivity(activity([1], getDate("2024-01-02")));
      const getTestActivityMock = vi
        .spyOn(Ape.users, "getTestActivity")
        .mockResolvedValue({ status: 500, body: { message: "err" } } as never);

      await expect(loadAllYearsTestActivity()).resolves.toEqual(false);
      await loadAllYearsTestActivity();

      expect(getTestActivityMock).toHaveBeenCalledTimes(2);
      expect(getTestActivity()).toHaveLength(1);
    });
  });
});

function getDate(date: string): Date {
  return new UTCDateMini(Dates.parseISO(`${date}T00:00:00Z`));
}

function getData(from: string, to: string): number[] {
  const start = getDate(from);
  const end = getDate(to);

  return Dates.eachDayOfInterval({ start, end }).map((it) =>
    Dates.getDayOfYear(it),
  );
}

function activity(
  testsByDays: (number | null)[],
  lastDay: Date,
): { testsByDays: (number | null)[]; lastDay: number } {
  return { testsByDays, lastDay: lastDay.getTime() };
}
