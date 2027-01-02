import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// jsdom has no font metrics: a deterministic stub keeps the scene layout stable
vi.mock("@tanstack/charts/scene", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@tanstack/charts/scene")>();
  return {
    ...actual,
    createChartScene: (
      definition: unknown,
      size: { width: number; height: number },
    ) =>
      actual.createChartScene(definition as never, size, {
        measureText: (text: string) => ({
          x: 0,
          y: 0,
          width: text.length * 6,
          height: 10,
        }),
      }),
  };
});

import { UTCDateMini } from "@date-fns/utc/date/mini";
import { createChartScene } from "@tanstack/charts/scene";
import { tooltip as tooltipExtension } from "@tanstack/charts/tooltip";
import { eachDayOfInterval, getDayOfYear, parseISO } from "date-fns";

import { __testing } from "../../../../src/ts/components/pages/profile/ActivityCalendar";
import { Theme } from "../../../../src/ts/constants/themes";
import {
  TestActivityDay,
  toTestActivityDays,
} from "../../../../src/ts/states/test-activity";

/** Fixed level colours for the definition tests (levels 0-4). */
const LEVEL_COLORS = ["#000000", "#333333", "#808080", "#bfbfbf", "#ffffff"];

/** The focus outline colour for the definition tests. */
const FOCUS_STROKE = "#444444";

describe("__testing.getActivityWindow", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("last 12 months: 52 weeks ending today (UTC), starting on firstDayOfWeek", () => {
    vi.setSystemTime(getDate("2024-04-10")); // a Wednesday

    const window = __testing.getActivityWindow([], "current", 0);

    expect(window?.start).toEqual(getDate("2023-04-09")); // the Sunday before
    expect(window?.end).toEqual(getDate("2024-04-10"));
  });

  it("last 12 months: exactly 52 weeks when today ends the week", () => {
    // no trailing partial week: a Sunday ends the firstDayOfWeek=1 week
    vi.setSystemTime(getDate("2024-04-14"));

    const window = __testing.getActivityWindow([], "current", 1);

    expect(window?.start).toEqual(getDate("2023-04-17"));
    expect(window?.end).toEqual(getDate("2024-04-14"));
  });

  it("a full UTC year", () => {
    vi.setSystemTime(getDate("2024-08-01"));

    const window = __testing.getActivityWindow([], 2024, 0);

    expect(window?.start).toEqual(getDate("2024-01-01"));
    expect(window?.end).toEqual(getDate("2024-12-31"));
  });

  it("the current year has a window before its first test", () => {
    vi.setSystemTime(getDate("2025-03-01"));

    expect(__testing.getActivityWindow([], 2025, 0)).not.toBeUndefined();
  });

  it("a past year without activity has no window", () => {
    vi.setSystemTime(getDate("2025-03-01"));
    const days: TestActivityDay[] = [{ date: getDate("2024-12-31"), tests: 2 }];

    expect(__testing.getActivityWindow(days, 2023, 0)).toBeUndefined();
    expect(__testing.getActivityWindow(days, 2024, 0)).not.toBeUndefined();
  });
});

describe("__testing.getActivityDays", () => {
  it("zero-fills the window and places days on the week x weekday grid", () => {
    // dataset: one test per day from 2023-04-10 to 2024-04-10, the count is
    // the day of the year (the legacy test fixture)
    vi.setSystemTime(getDate("2024-04-30"));
    const days = fixtureDays("2023-04-10", "2024-04-10");
    const window = __testing.getActivityWindow(days, "current", 0);
    if (window === undefined) throw new Error("no window");

    const rows = __testing.getActivityDays(days, window, 0);

    // 2023-04-30 (a Sunday) opens the window; data before it is ignored, and
    // the final week is completed to Saturday, like the legacy fillers
    expect(rows).toHaveLength(371);
    expect(rows[0]).toMatchObject({
      date: getDate("2023-04-30"),
      week: 0,
      weekday: 0,
      tests: 120,
    });
    expect(rows[1]).toMatchObject({
      date: getDate("2023-05-01"),
      week: 0,
      weekday: 1,
      tests: 121,
    });
    expect(rows[245]).toMatchObject({
      date: getDate("2023-12-31"),
      week: 35,
      weekday: 0, // a Sunday, the week's first day
      tests: 365,
    });
    expect(rows[246]).toMatchObject({
      date: getDate("2024-01-01"),
      week: 35,
      weekday: 1,
      tests: 1,
    });
    expect(rows[305]).toMatchObject({
      date: getDate("2024-02-29"),
      week: 43,
      weekday: 4, // a Thursday
      tests: 60,
    });
    expect(rows[346]).toMatchObject({
      date: getDate("2024-04-10"),
      week: 49,
      weekday: 3, // a Wednesday
      tests: 101,
    });
    expect(rows[366]).toMatchObject({
      date: getDate("2024-04-30"),
      week: 52,
      weekday: 2,
      tests: 0,
    });
  });

  it("places weekday 0 on firstDayOfWeek when weeks start on Monday", () => {
    vi.setSystemTime(getDate("2024-04-30"));
    const days = fixtureDays("2023-04-10", "2024-04-10");
    const window = __testing.getActivityWindow(days, "current", 1);
    if (window === undefined) throw new Error("no window");

    const rows = __testing.getActivityDays(days, window, 1);

    expect(rows[0]).toMatchObject({
      date: getDate("2023-05-01"), // a Monday
      week: 0,
      weekday: 0,
      tests: 121,
    });
    expect(rows[365]).toMatchObject({
      date: getDate("2024-04-30"),
      week: 52,
      weekday: 1,
      tests: 0,
    });
  });

  it("zero-fills gaps in the data inside the window", () => {
    vi.setSystemTime(getDate("2024-04-30"));
    const days = fixtureDays("2024-04-01", "2024-04-10");
    const window = __testing.getActivityWindow(days, "current", 0);
    if (window === undefined) throw new Error("no window");

    const rows = __testing.getActivityDays(days, window, 0);

    expect(rows[0]?.tests).toEqual(0);
    expect(rows[337]).toMatchObject({
      date: getDate("2024-04-01"),
      tests: 92,
    });
    expect(rows[346]).toMatchObject({
      date: getDate("2024-04-10"),
      tests: 101,
    });
    expect(rows[347]?.tests).toEqual(0);
  });
  it("completes the final week like the legacy fillers", () => {
    // today is the first day of the week: the legacy grid padded the week
    // ahead with empty cells, so the last column is a full week, not a
    // partial one
    vi.setSystemTime(getDate("2024-04-07")); // a Sunday
    const days = fixtureDays("2024-04-01", "2024-04-07");
    const window = __testing.getActivityWindow(days, "current", 0);
    if (window === undefined) throw new Error("no window");

    const rows = __testing.getActivityDays(days, window, 0);

    expect(rows).toHaveLength(371);
    expect(rows[363]).toMatchObject({ week: 51, weekday: 6 });
    expect(rows[364]).toMatchObject({ week: 52, weekday: 0 });
    // the padding days are zero-filled cells in the final column
    expect(rows[370]).toMatchObject({ week: 52, weekday: 6, tests: 0 });
  });
});

describe("__testing.getActivityLevels", () => {
  it("keeps the legacy levels over the fixture dataset (outlier trimming)", () => {
    vi.setSystemTime(getDate("2024-04-30"));
    const days = fixtureDays("2023-04-10", "2024-04-10");
    const window = __testing.getActivityWindow(days, "current", 0);
    if (window === undefined) throw new Error("no window");
    const rows = __testing.getActivityDays(days, window, 0);

    const levels = __testing.getActivityLevels(rows.map((it) => it.tests));

    // worked from the legacy behaviour: the trimmed middle of the
    // day-of-year counts averages ~188, so the thresholds land at
    // 93 / 188 / 282 (the fixture's expectations, kept verbatim
    // from the legacy spec)
    expect(levels[1]).toEqual(2); // 2023-05-01: 121 tests
    expect(levels[245]).toEqual(4); // 2023-12-31: 365 tests
    expect(levels[246]).toEqual(1); // 2024-01-01: 1 test
    expect(levels[305]).toEqual(1); // 2024-02-29: 60 tests
    expect(levels[346]).toEqual(2); // 2024-04-10: 101 tests
    for (let i = 347; i <= 366; i++) {
      expect(levels[i]).toEqual(0); // no activity after the last test
    }
  });

  it("trims 10% off each end of the non-zero counts", () => {
    // 21 non-zero counts, 10..30: trims two off each end, middle 12..28
    const tests = Array.from({ length: 21 }, (_, i) => i + 10);

    expect(__testing.getActivityBuckets(tests)).toEqual([10, 20, 30]);
  });

  it("levels 1-4 against the thresholds, zero stays 0", () => {
    const tests = [0, 1, 10, 20, 30, 100];

    expect(__testing.getActivityLevels(tests)).toEqual([0, 1, 1, 2, 3, 4]);
  });
});

describe("__testing.getActivityMonths", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  // known-good literals ported from the legacy getMonths spec
  it("last 12 months ending 2024-04-10, weeks start Sunday", () => {
    vi.setSystemTime(getDate("2024-04-10"));
    const window = __testing.getActivityWindow([], "current", 0);
    if (window === undefined) throw new Error("no window");

    // spans of 4,4,4,5,4,4,5,4,5,4,4,5 weeks; the trailing 1-week partial
    // (Apr 2024) is not labelled
    expect(__testing.getActivityMonths(window, 0)).toEqual([
      { week: 0, text: "apr" },
      { week: 4, text: "may" },
      { week: 8, text: "jun" },
      { week: 12, text: "jul" },
      { week: 17, text: "aug" },
      { week: 21, text: "sep" },
      { week: 25, text: "oct" },
      { week: 30, text: "nov" },
      { week: 34, text: "dec" },
      { week: 39, text: "jan" },
      { week: 43, text: "feb" },
      { week: 47, text: "mar" },
    ]);
  });

  it("last 12 months ending 2024-04-10, weeks start Monday", () => {
    vi.setSystemTime(getDate("2024-04-10"));
    const window = __testing.getActivityWindow([], "current", 1);
    if (window === undefined) throw new Error("no window");

    expect(__testing.getActivityMonths(window, 1)).toEqual([
      { week: 0, text: "apr" },
      { week: 3, text: "may" },
      { week: 8, text: "jun" },
      { week: 12, text: "jul" },
      { week: 17, text: "aug" },
      { week: 21, text: "sep" },
      { week: 25, text: "oct" },
      { week: 30, text: "nov" },
      { week: 34, text: "dec" },
      { week: 38, text: "jan" },
      { week: 43, text: "feb" },
      { week: 47, text: "mar" },
    ]);
  });

  it("keeps an empty first label when the window opens mid-month", () => {
    vi.setSystemTime(getDate("2024-04-24"));
    const window = __testing.getActivityWindow([], "current", 0);
    if (window === undefined) throw new Error("no window");

    // the 2-week April partial opens the window with an empty name, keeping
    // the later labels on their columns
    expect(__testing.getActivityMonths(window, 0)).toEqual([
      { week: 0, text: "" },
      { week: 2, text: "may" },
      { week: 6, text: "jun" },
      { week: 10, text: "jul" },
      { week: 15, text: "aug" },
      { week: 19, text: "sep" },
      { week: 23, text: "oct" },
      { week: 28, text: "nov" },
      { week: 32, text: "dec" },
      { week: 37, text: "jan" },
      { week: 41, text: "feb" },
      { week: 45, text: "mar" },
      { week: 50, text: "apr" },
    ]);
  });

  it("a full UTC year (2023, weeks start Monday)", () => {
    vi.setSystemTime(getDate("2023-05-10"));
    const window = __testing.getActivityWindow([], 2023, 1);
    if (window === undefined) throw new Error("no window");

    expect(__testing.getActivityMonths(window, 1)).toEqual([
      { week: 0, text: "jan" },
      { week: 6, text: "feb" },
      { week: 10, text: "mar" },
      { week: 14, text: "apr" },
      { week: 18, text: "may" },
      { week: 23, text: "jun" },
      { week: 27, text: "jul" },
      { week: 32, text: "aug" },
      { week: 36, text: "sep" },
      { week: 40, text: "oct" },
      { week: 45, text: "nov" },
      { week: 49, text: "dec" },
    ]);
  });

  it("a full UTC year (2024, weeks start Sunday)", () => {
    vi.setSystemTime(getDate("2024-05-10"));
    const window = __testing.getActivityWindow([], 2024, 0);
    if (window === undefined) throw new Error("no window");

    expect(__testing.getActivityMonths(window, 0)).toEqual([
      { week: 0, text: "jan" },
      { week: 5, text: "feb" },
      { week: 9, text: "mar" },
      { week: 14, text: "apr" },
      { week: 18, text: "may" },
      { week: 22, text: "jun" },
      { week: 27, text: "jul" },
      { week: 31, text: "aug" },
      { week: 35, text: "sep" },
      { week: 40, text: "oct" },
      { week: 44, text: "nov" },
      { week: 48, text: "dec" },
    ]);
  });
});

describe("__testing.getActivityDayLabel", () => {
  it("with activity", () => {
    expect(__testing.getActivityDayLabel(getDate("2025-05-12"), 3)).toEqual(
      "3 tests on Monday 12 May 2025",
    );
    expect(__testing.getActivityDayLabel(getDate("2025-05-12"), 1)).toEqual(
      "1 test on Monday 12 May 2025",
    );
  });

  it("without activity", () => {
    expect(__testing.getActivityDayLabel(getDate("2024-04-08"), 0)).toEqual(
      "no activity on Monday 08 Apr 2024",
    );
  });

  it("names the UTC day, not the local one", () => {
    // 2025-01-01T00:00Z is still Dec 31 for anyone west of UTC
    const date = new UTCDateMini(parseISO("2025-01-01T00:00:00Z"));

    expect(__testing.getActivityDayLabel(date, 1)).toEqual(
      "1 test on Wednesday 01 Jan 2025",
    );
  });
});

describe("__testing.calendarMargin / __testing.calendarChartHeight", () => {
  it("sizes the left margin to the weekday labels shown at the width", () => {
    // full names, 3 letters, hidden (the responsive y-axis breakpoints)
    expect(__testing.calendarMargin(1000)).toMatchObject({ left: 70 });
    expect(__testing.calendarMargin(680)).toMatchObject({ left: 30 });
    expect(__testing.calendarMargin(679)).toMatchObject({ left: 10 });
    // the other sides are constant: month labels below, small gutters
    expect(__testing.calendarMargin(1000)).toMatchObject({
      top: 6,
      right: 6,
      bottom: 21,
    });
  });

  it("keeps the cells square: the y-band step equals the x-band step", () => {
    const weeks = 53;
    for (const width of [1248, 900, 700, 500]) {
      const margin = __testing.calendarMargin(width);
      const height = __testing.calendarChartHeight(width, weeks);
      const plotWidth = width - margin.left - margin.right;
      const plotHeight = height - margin.top - margin.bottom;
      // the ceil in __testing.calendarChartHeight may leave at most 1px for the rows
      expect(plotHeight / 7).toBeLessThanOrEqual(plotWidth / weeks + 1 / 7);
      expect(plotHeight / 7).toBeGreaterThanOrEqual(plotWidth / weeks - 1 / 7);
    }
  });

  it("grows the height with the width (53 weeks, full mode)", () => {
    // plotWidth 1248 - 70 - 6 = 1172: x-step 1172/53, height = 6 + 7·step + 21
    expect(__testing.calendarChartHeight(1248, 53)).toEqual(182);
    // more week columns at the same width: shorter rows
    expect(__testing.calendarChartHeight(1248, 54)).toBeLessThan(
      __testing.calendarChartHeight(1248, 53),
    );
  });
});

describe("__testing.activityLevelColors", () => {
  it("bg, main at 20/50/75% over sub-alt, then main", () => {
    // pure black/white extremes: the blends read off the weights directly
    const theme: Theme = {
      bg: "#000000",
      main: "#ffffff",
      caret: "#000000",
      sub: "#000000",
      subAlt: "#000000",
      text: "#000000",
      error: "#000000",
      errorExtra: "#000000",
      colorfulError: "#000000",
      colorfulErrorExtra: "#000000",
    };

    expect(__testing.activityLevelColors(theme)).toEqual(LEVEL_COLORS);
  });
});

describe("__testing.buildActivityCalendarDefinition", () => {
  it("maps every in-window day to a cell on the week x weekday band scales", () => {
    vi.setSystemTime(getDate("2024-04-10"));
    const days = fixtureDays("2023-04-10", "2024-04-10");
    const window = __testing.getActivityWindow(days, "current", 0);
    if (window === undefined) throw new Error("no window");
    const rows = __testing.getActivityDays(days, window, 0);
    const levels = __testing.getActivityLevels(rows.map((it) => it.tests));
    const model = rows.map((it, i) => ({ ...it, level: levels[i] ?? 0 }));
    const months = __testing.getActivityMonths(window, 0);

    const scene = sceneAt(
      __testing.buildActivityCalendarDefinition(model, {
        months,
        firstDayOfWeek: 0,
        levelColors: LEVEL_COLORS,
        focusStroke: FOCUS_STROKE,
      }),
      1200,
      160,
    );

    expect(scene.scales["x"]?.domain).toEqual(
      Array.from({ length: 53 }, (_, i) => i),
    );
    expect(scene.scales["y"]?.domain).toEqual([0, 1, 2, 3, 4, 5, 6]);
    // one interaction point per in-window day; the grid completes the final
    // week: 2023-04-09..2024-04-13 (today, a Wednesday, padded to Saturday),
    // 371 days
    expect(scene.points).toHaveLength(371);
    expect(scene.points[0]).toMatchObject({ xValue: 0, yValue: 0 });
    expect(scene.points[266]).toMatchObject({
      xValue: 38,
      yValue: 0, // a Sunday
      datum: expect.objectContaining({ key: "2023-12-31", tests: 365 }),
    });
    expect(scene.points[367]).toMatchObject({
      xValue: 52,
      yValue: 3,
      datum: expect.objectContaining({ key: "2024-04-10", tests: 101 }),
    });
    expect(scene.points[370]).toMatchObject({
      xValue: 52,
      yValue: 6,
      datum: expect.objectContaining({ key: "2024-04-13", tests: 0 }),
    });
  });

  it("colours levels 0-4 with the passed level colours", () => {
    vi.setSystemTime(getDate("2024-04-10"));
    const days = fixtureDays("2023-04-10", "2024-04-10");
    const window = __testing.getActivityWindow(days, "current", 0);
    if (window === undefined) throw new Error("no window");
    const rows = __testing.getActivityDays(days, window, 0);
    const levels = __testing.getActivityLevels(rows.map((it) => it.tests));
    const model = rows.map((it, i) => ({ ...it, level: levels[i] ?? 0 }));

    const scene = sceneAt(
      __testing.buildActivityCalendarDefinition(model, {
        months: __testing.getActivityMonths(window, 0),
        firstDayOfWeek: 0,
        levelColors: LEVEL_COLORS,
        focusStroke: FOCUS_STROKE,
      }),
      1200,
      160,
    );

    // buckets over this window are 91 / 182 / 274
    expect(scene.points[0]?.color).toEqual(LEVEL_COLORS[0]); // 0 tests
    expect(scene.points[267]?.color).toEqual(LEVEL_COLORS[1]); // 2024-01-01: 1 test
    expect(scene.points[266]?.color).toEqual(LEVEL_COLORS[4]); // 2023-12-31: 365 tests
    expect(scene.points[367]?.color).toEqual(LEVEL_COLORS[2]); // 2024-04-10: 101 tests
  });

  it("keeps the tooltip and keyboard as definition options, not spec keys", () => {
    vi.setSystemTime(getDate("2024-04-10"));
    const days = fixtureDays("2023-04-10", "2024-04-10");
    const window = __testing.getActivityWindow(days, "current", 0);
    if (window === undefined) throw new Error("no window");
    const rows = __testing.getActivityDays(days, window, 0);
    const levels = __testing.getActivityLevels(rows.map((it) => it.tests));
    const model = rows.map((it, i) => ({ ...it, level: levels[i] ?? 0 }));

    const definition = __testing.buildActivityCalendarDefinition(model, {
      months: __testing.getActivityMonths(window, 0),
      firstDayOfWeek: 0,
      levelColors: LEVEL_COLORS,
      focusStroke: FOCUS_STROKE,
    }) as unknown as {
      chart: (context: { width: number; height: number }) => object;
      keyboard: boolean;
      tooltip: { use: unknown; content: (points: unknown[]) => object };
    };

    // the responsive builder's spec is a ChartSpecBase: a tooltip (or
    // keyboard) key inside it would be ignored by the runtime
    const spec = definition.chart({ width: 1200, height: 160 });
    expect(spec).not.toHaveProperty("tooltip");
    expect(definition.keyboard).toBe(true);
    expect(definition.tooltip.use).toBe(tooltipExtension);
    expect(definition.tooltip.content([])).toEqual({ rows: [] });
    // rows[367] for this window: 2024-04-10, 101 tests (the grid opens on
    // 2023-04-09, so the day-of-year indexing differs from the 04-30 window)
    expect(definition.tooltip.content([{ datum: model[367] }])).toEqual({
      rows: [
        {
          label: "101 tests on Wednesday 10 Apr 2024",
          value: "",
        },
      ],
    });
  });
});

/** The scene bits the spec asserts on. */
type ActivityCalendarScene = {
  scales: Record<string, { domain?: unknown } | null>;
  points: {
    xValue?: number | string;
    yValue?: number | string;
    color?: string;
    datum?: unknown;
  }[];
};

/** Compiles the responsive definition at a fixed surface size, the same
 * resolution the chart runtime performs before building the scene. */
describe("TZ independence: UTC anchoring", () => {
  // the chart's date model must not shift with the local timezone: `now` is
  // pinned to non-midnight UTC instants, so the local wall-clock day differs
  // from the UTC day in extreme offsets (+14, -3:30, +5:30, ...). Fake
  // timers are installed explicitly: `vi.setSystemTime` alone auto-installs
  // a Date mock that breaks date-fns' `instanceof Date` check, dropping the
  // UTCDateMini subclass (and the UTC semantics) from some date-fns calls
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("current window ends on the UTC day of now, not the local day", () => {
    // 2024-04-10T23:30Z: in Pacific/Kiritimati (+14) the local wall clock is
    // 2024-04-11T13:30 (the NEXT UTC day). A local-anchored impl would end
    // the window on 2024-04-11.
    vi.setSystemTime(Date.parse("2024-04-10T23:30:00Z"));

    const sunday = __testing.getActivityWindow([], "current", 0);
    expect(sunday?.start.toISOString()).toBe("2023-04-09T00:00:00.000Z");
    expect(sunday?.end.toISOString()).toBe("2024-04-10T00:00:00.000Z");

    const monday = __testing.getActivityWindow([], "current", 1);
    expect(monday?.start.toISOString()).toBe("2023-04-10T00:00:00.000Z");
    expect(monday?.end.toISOString()).toBe("2024-04-10T00:00:00.000Z");
  });

  it("year window is the UTC calendar year", () => {
    // 2024-06-15T12:00Z: in Pacific/Pago_Pago (-11) the local wall clock is
    // 2024-06-14T23:00.
    vi.setSystemTime(Date.parse("2024-06-15T12:00:00Z"));

    const window = __testing.getActivityWindow([], 2024, 0);
    expect(window?.start.toISOString()).toBe("2024-01-01T00:00:00.000Z");
    expect(window?.end.toISOString()).toBe("2024-12-31T00:00:00.000Z");
  });

  it("day keys are UTC dates; tests land on the UTC day", () => {
    // 2024-04-30T18:00Z: in Pacific/Kiritimati (+14) the local wall clock is
    // 2024-05-01T08:00 (local "today" = May 1st, UTC today = April 30th).
    vi.setSystemTime(Date.parse("2024-04-30T18:00:00Z"));
    const days = fixtureDays("2023-04-10", "2024-04-10");
    const window = __testing.getActivityWindow(days, "current", 0);
    if (window === undefined) throw new Error("no window");

    const rows = __testing.getActivityDays(days, window, 0);
    expect(rows).toHaveLength(371); // 53 full weeks, grid 2023-04-30..2024-05-04

    const byKey = new Map(rows.map((it) => [it.key, it]));
    expect(byKey.get("2023-04-30")).toMatchObject({
      week: 0,
      weekday: 0,
      tests: 120,
    });
    expect(byKey.get("2024-04-10")).toMatchObject({
      week: 49,
      weekday: 3,
      tests: 101,
    });
    // UTC today is empty; the data day is the UTC date, not the local one
    expect(byKey.get("2024-04-30")).toMatchObject({
      week: 52,
      weekday: 2,
      tests: 0,
    });
  });

  it("month labels are UTC months of the UTC window", () => {
    // same UTC day as the known-good literal test (2024-04-10T00:00Z), but a
    // non-midnight instant: in +14 the local day is 2024-04-11
    vi.setSystemTime(Date.parse("2024-04-10T23:30:00Z"));
    const window = __testing.getActivityWindow([], "current", 0);
    if (window === undefined) throw new Error("no window");

    expect(__testing.getActivityMonths(window, 0)).toEqual([
      { week: 0, text: "apr" },
      { week: 4, text: "may" },
      { week: 8, text: "jun" },
      { week: 12, text: "jul" },
      { week: 17, text: "aug" },
      { week: 21, text: "sep" },
      { week: 25, text: "oct" },
      { week: 30, text: "nov" },
      { week: 34, text: "dec" },
      { week: 39, text: "jan" },
      { week: 43, text: "feb" },
      { week: 47, text: "mar" },
    ]);
  });

  it("the seeded data day is the UTC day of lastDay", () => {
    const days = toTestActivityDays({
      testsByDays: [null, 5],
      // in Pacific/Kiritimati (+14) this instant is 2024-04-11T13:30 local
      lastDay: Date.parse("2024-04-10T23:30:00Z"),
    });
    expect(days.map((it) => it.date.toISOString())).toEqual([
      "2024-04-09T00:00:00.000Z",
      "2024-04-10T00:00:00.000Z",
    ]);
    expect(days.map((it) => it.tests)).toEqual([0, 5]);
  });

  it("tooltip labels format the UTC date", () => {
    expect(__testing.getActivityDayLabel(getDate("2025-05-13"), 3)).toBe(
      "3 tests on Tuesday 13 May 2025",
    );
    expect(__testing.getActivityDayLabel(getDate("2025-05-13"), 0)).toBe(
      "no activity on Tuesday 13 May 2025",
    );
  });
});

function sceneAt(
  definition: unknown,
  width: number,
  height: number,
): ActivityCalendarScene {
  const { chart } = definition as {
    chart: (context: { width: number; height: number }) => object;
  };
  return createChartScene(chart({ width, height }) as never, {
    width,
    height,
  }) as unknown as ActivityCalendarScene;
}

function getDate(date: string): Date {
  return new UTCDateMini(parseISO(`${date}T00:00:00Z`));
}

/** The legacy fixture: one test per day, the count is the day of the year. */
function fixtureDays(from: string, to: string): TestActivityDay[] {
  const days = eachDayOfInterval({
    start: getDate(from),
    end: getDate(to),
  });
  return toTestActivityDays({
    testsByDays: days.map((it) => getDayOfYear(it)),
    lastDay: getDate(to).valueOf(),
  });
}
