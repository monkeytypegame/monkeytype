import { UTCDateMini } from "@date-fns/utc/date/mini";
import { cell, defineChart } from "@tanstack/charts";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleOrdinal } from "@tanstack/charts/scales/ordinal";
import { Chart } from "@tanstack/charts/solid";
import { tooltip } from "@tanstack/charts/tooltip";
import {
  addDays,
  Day,
  differenceInDays,
  differenceInWeeks,
  eachMonthOfInterval,
  endOfMonth,
  isBefore,
  nextDay,
  previousDay,
  startOfDay,
  startOfMonth,
  subWeeks,
} from "date-fns";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  JSXElement,
  on,
  Show,
} from "solid-js";

import { get as getSeverConfiguration } from "../../../ape/server-configuration";
import { Theme } from "../../../constants/themes";
import { useRefWithUtils } from "../../../hooks/useRefWithUtils";
import { getUserData } from "../../../queries/user";
import {
  getCurrentYear,
  loadAllYearsTestActivity,
  type TestActivityDay,
} from "../../../states/test-activity";
import { getTheme } from "../../../theme/state";
import { blendTwoHexColors } from "../../../utils/colors";
import { getFirstDayOfTheWeek } from "../../../utils/date-and-time";
import SlimSelect, { SlimSelectProps } from "../../common/SlimSelect";

/** The visible window, in UTC days. */
type ActivityCalendarWindow = {
  start: Date;
  end: Date;
};

/** A window day placed on the week (x) by weekday (y) grid. */
type ActivityCalendarDay = {
  /** The UTC day, e.g. `2025-05-13` */
  key: string;
  date: Date;
  /** 0-based week column within the window */
  week: number;
  /** 0-based weekday row; 0 is `firstDayOfWeek` */
  weekday: number;
  tests: number;
  level: 0 | 1 | 2 | 3 | 4;
};

/** A months-row label at an explicit week column. */
type ActivityCalendarMonth = {
  /** The week column the month's span starts at */
  week: number;
  text: string;
};

/**
 * The visible window, the legacy calendar's start and end: the last 52 weeks
 * up to today ("current", starting on `firstDayOfWeek`), or the full UTC
 * `year`. The partial first and last weeks are completed to full weeks where
 * they are rendered as cells (getActivityDays), like the legacy filler cells;
 * the months row works on these unpadded boundaries, like the legacy
 * getMonths. Undefined for past years without activity; the current year has
 * a window before its first test.
 */
function getActivityWindow(
  days: readonly TestActivityDay[],
  year: number | "current",
  firstDayOfWeek: Day,
): ActivityCalendarWindow | undefined {
  if (year === "current") {
    const end = startOfDay(new UTCDateMini());
    // show the last 52 weeks, not one year, to avoid a 54-week grid
    let start = addDays(subWeeks(end, 52), 1);
    if (start.getDay() !== firstDayOfWeek) {
      start = previousDay(start, firstDayOfWeek);
    }
    return { start, end };
  }

  // built directly (not startOfYear/endOfYear): date-fns' constructFrom
  // checks `instanceof Date`, which drops the UTCDateMini subclass (and the
  // UTC semantics) under some Date mocks, eg. vitest's auto-installed fake
  // timers
  const start = new UTCDateMini(Date.UTC(year, 0, 1));
  const end = new UTCDateMini(Date.UTC(year, 11, 31));
  if (
    year !== getCurrentYear() &&
    !days.some((it) => it.date.getUTCFullYear() === year)
  ) {
    return undefined;
  }
  return { start, end };
}

/**
 * Zero-fills the window with one row per day, placed on the grid. The legacy
 * calendar rendered the partial first and last weeks as empty filler cells, so
 * the grid completes them to full weeks: it starts on `firstDayOfWeek` and
 * ends on the week's last day, and the week column counts full weeks from the
 * grid start.
 */
function getActivityDays(
  days: readonly TestActivityDay[],
  window: ActivityCalendarWindow,
  firstDayOfWeek: Day,
): Omit<ActivityCalendarDay, "level">[] {
  const lastDayOfWeek = ((firstDayOfWeek + 6) % 7) as Day;
  const gridStart =
    window.start.getDay() !== firstDayOfWeek
      ? previousDay(window.start, firstDayOfWeek)
      : window.start;
  const gridEnd =
    window.end.getDay() !== lastDayOfWeek
      ? nextDay(window.end, lastDayOfWeek)
      : window.end;
  const tests = new Map(days.map((it) => [it.date.valueOf(), it.tests]));
  const result: Omit<ActivityCalendarDay, "level">[] = [];
  for (
    let date = gridStart;
    !isBefore(gridEnd, date);
    date = addDays(date, 1)
  ) {
    result.push({
      key: date.toISOString().slice(0, 10),
      date,
      // from the grid start, which lies on `firstDayOfWeek`: the legacy cells
      // counted the leading fillers as cells, so a year window's first week
      // starts at its padded start, not at January 1st
      week: Math.floor(differenceInDays(date, gridStart) / 7),
      weekday: (date.getDay() - firstDayOfWeek + 7) % 7,
      tests: tests.get(date.valueOf()) ?? 0,
    });
  }
  return result;
}

/**
 * The level thresholds over the window's test counts: trims 10% off each end
 * of the non-zero counts and averages the middle, so a few outlier days can't
 * flatten the rest. Thresholds at mid/2, mid, 1.5·mid for levels 1–3; above
 * is 4.
 */
function getActivityBuckets(tests: readonly number[]): number[] {
  const sorted = [...tests].filter((it) => it > 0).sort((a, b) => a - b);
  const trimmed = sorted.slice(
    Math.round(sorted.length * 0.1),
    sorted.length - Math.round(sorted.length * 0.1),
  );
  const sum = trimmed.reduce((a, c) => a + c, 0);
  const mid = sum / trimmed.length;
  return [Math.floor(mid / 2), Math.round(mid), Math.round(mid * 1.5)];
}

/** The level per window day: 0 for no tests, 1–4 against the thresholds. */
function getActivityLevels(
  tests: readonly number[],
): ActivityCalendarDay["level"][] {
  const buckets = getActivityBuckets(tests);
  return tests.map((testsOnDay): ActivityCalendarDay["level"] => {
    if (testsOnDay === 0) return 0;
    for (let b = 0; b < 4; b++) {
      if (testsOnDay <= (buckets[b] ?? 0)) return (b + 1) as 0 | 1 | 2 | 3 | 4;
    }
    return 4;
  });
}

/** Month name (UTC), the legacy `format(month, "MMM").toLowerCase()`. */
const monthName = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
});

/**
 * The months-row labels: one per month the window covers, at the week column
 * where the month's week-aligned span starts. Spans connect without gaps, so
 * a label's column is the sum of all earlier spans, rendered or not; short
 * (≤L 2 week) partials render only when they open the window (with an empty
 * name, keeping the later labels aligned).
 */
function getActivityMonths(
  window: ActivityCalendarWindow,
  firstDayOfWeek: Day,
): ActivityCalendarMonth[] {
  const lastDayOfWeek = ((firstDayOfWeek + 6) % 7) as Day;
  const months = eachMonthOfInterval({
    start: window.start,
    end: window.end,
  });
  const results: ActivityCalendarMonth[] = [];
  let week = 0;
  for (let i = 0; i < months.length; i++) {
    const month = months[i] as Date;
    let start = i === 0 ? window.start : startOfMonth(month);
    let end = i === months.length - 1 ? window.end : endOfMonth(start);

    if (start.getDay() !== firstDayOfWeek) {
      start =
        i === 0
          ? previousDay(start, firstDayOfWeek)
          : nextDay(start, firstDayOfWeek);
    }
    if (end.getDay() !== lastDayOfWeek) {
      end = nextDay(end, lastDayOfWeek);
    }

    const weeks = differenceInWeeks(end, start, { roundingMethod: "ceil" });
    if (weeks > 2) {
      results.push({ week, text: monthName.format(month).toLowerCase() });
      week += weeks;
    } else if (i === 0) {
      results.push({ week, text: "" });
      week += weeks;
    }
  }
  return results;
}

/**
 * The per-day tooltip label, e.g. `3 tests on Monday 13 May 2025`. UTC-
 * formatted: the activity days are UTC days, so the label must not shift with
 * the browser timezone. Intl `formatToParts` rebuilds the date-fns
 * `EEEE dd MMM yyyy` pattern (without en-GB's weekday comma).
 */
const activityDayParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  weekday: "long",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

function getActivityDayLabel(date: Date, tests: number): string {
  const day = activityDayParts
    .formatToParts(date)
    .filter((it) => it.type !== "literal")
    .map((it) => it.value)
    .join(" ");
  return tests > 0
    ? `${tests} ${tests === 1 ? "test" : "tests"} on ${day}`
    : `no activity on ${day}`;
}

/**
 * The five level colours: the background, the main colour at 20/50/75% over
 * the sub-alt (the same mixes the legacy calendar's color-mix tokens used),
 * then the main colour. Shared by the chart's colour scale (the cell fills)
 * and the Solid legend swatches.
 */
function activityLevelColors(theme: Theme): string[] {
  return [
    theme.bg,
    blendTwoHexColors(theme.subAlt, theme.main, 0.2),
    blendTwoHexColors(theme.subAlt, theme.main, 0.5),
    blendTwoHexColors(theme.subAlt, theme.main, 0.75),
    theme.main,
  ];
}

const DAY_NAMES = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

/** The weekday-row label for row `i`, the legacy alternating parity. */
function weekdayLabel(
  i: number,
  firstDayOfWeek: Day,
  shorten: boolean,
): string {
  if (i % 2 === firstDayOfWeek % 2) return "";
  const name = DAY_NAMES[(firstDayOfWeek + i) % 7] ?? "";
  return shorten ? name.substring(0, 3) : name;
}

/**
 * The chart margins: explicit, so the plot area is fully determined by the
 * surface size (the auto margins measure the painted labels instead, which
 * `calendarChartHeight` can't account for). The left side sizes to the
 * widest weekday label the responsive y-axis shows at `width` (12px theme
 * font, verified in the browser); the bottom holds the 12px month labels.
 */
function calendarMargin(width: number): {
  top: number;
  right: number;
  bottom: number;
  left: number;
} {
  return {
    top: 6,
    right: 6,
    bottom: 21,
    left: width < 680 ? 10 : width < 1000 ? 30 : 70,
  };
}

/**
 * The host height that keeps the cells square: the x-band step
 * (plot width over the week columns, no band padding) must equal the y-band
 * step (plot height over the 7 weekday rows), catalog 118's
 * `calendarChartHeight`. Rounded up; the last row absorbs at most 1px.
 */
function calendarChartHeight(width: number, weeks: number): number {
  const margin = calendarMargin(width);
  const plotWidth = Math.max(1, width - margin.left - margin.right);
  return Math.ceil(margin.top + (plotWidth * 7) / weeks + margin.bottom);
}

/**
 * The TanStack definition of the activity calendar: one `cell` mark per
 * in-window day on a week x weekday band grid, an ordinal colour scale over
 * the five levels, the months row as x-axis ticks and the weekday column as
 * responsive y-axis ticks, the explicit `calendarMargin`. A primary-focus
 * state on the cell outlines the whole square (the built-in focus ring is a
 * scene dot and is disabled). The tooltip, keyboard and focusRing options
 * are the definition's second argument: the responsive
 * builder's returned spec is a `ChartSpecBase`, which has no `tooltip` or
 * `keyboard` keys, so the runtime ignores them there (the static
 * `SpeedHistogram` definition is not affected).
 * Pure: asserted in
 * __tests__/components/pages/profile/ActivityCalendar.spec.tsx.
 */
function buildActivityCalendarDefinition(
  days: ActivityCalendarDay[],
  options: {
    months: ActivityCalendarMonth[];
    firstDayOfWeek: Day;
    levelColors: string[];
    focusStroke: string;
  },
) {
  const { months, firstDayOfWeek, levelColors, focusStroke } = options;
  const weekCount = Math.max(0, ...days.map((it) => it.week)) + 1;
  const monthLabels = new Map(months.map((it) => [it.week, it.text]));

  return defineChart(
    ({ width }) => ({
      marks: [
        cell(days, {
          x: "week",
          y: "weekday",
          color: "level",
          key: "key",
          // the legacy gap is 0.25em wide, shrinking as the container narrows
          inset: width >= 1000 ? 2 : width >= 680 ? 1.5 : 1,
          radius: width >= 1000 ? 2 : width >= 680 ? 1.5 : 1,
          // primary focus (hover or keyboard) outlines the whole cell instead
          // of the built-in dot ring
          states: [
            {
              when: { focus: "primary" },
              style: {
                stroke: focusStroke,
                strokeWidth: width >= 1000 ? 2 : width >= 680 ? 1.5 : 1,
              },
            },
          ],
        }),
      ],
      scales: {
        x: {
          scale: () =>
            scaleBand<number>().domain(
              Array.from({ length: weekCount }, (_, i) => i),
            ),
          axis: {
            line: false,
            ticks: {
              size: 0,
              values: months.map((it) => it.week),
              format: (week: number) => monthLabels.get(week) ?? "",
            },
          },
        },
        y: {
          scale: () => scaleBand<number>().domain([0, 1, 2, 3, 4, 5, 6]),
          // full names, then 3 letters, then hidden, like the legacy media
          // queries
          axis:
            width < 680
              ? false
              : {
                  line: false,
                  ticks: {
                    size: 0,
                    values: [0, 1, 2, 3, 4, 5, 6],
                    format: (weekday: number) =>
                      weekdayLabel(weekday, firstDayOfWeek, width < 1000),
                  },
                },
        },
      },
      color: {
        scale: scaleOrdinal<number, string>()
          .domain([0, 1, 2, 3, 4])
          .range(levelColors),
      },
      margin: calendarMargin(width),
    }),
    {
      // an improvement over the legacy balloon: keyboard focus + pinning
      keyboard: true,
      // the cell's primary-focus state replaces the built-in dot ring
      focusRing: false,
      tooltip: {
        use: tooltip,
        // the responsive definition overload erases the spec types, so the
        // tooltip points are annotated (the static overload infers them);
        // `value` is a required row field the legacy single-line label doesn't
        // use, like SpeedHistogram's `value: ""`
        content: (points: readonly { datum: ActivityCalendarDay }[]) => {
          const point = points[0];
          if (point === undefined) return { rows: [] };
          return {
            rows: [
              {
                label: getActivityDayLabel(point.datum.date, point.datum.tests),
                value: "",
              },
            ],
          };
        },
      },
    },
  );
}

const firstDayOfTheWeek = getFirstDayOfTheWeek();

/**
 * The activity calendar: a TanStack Charts `cell` grid over the visible
 * window, with the Solid chrome around it (year dropdown, total-tests title,
 * less→more legend, UTC note, no-data state). Works only on `days` and
 * computes the window, levels, months and weekdays itself. The chart host's
 * width is measured so `calendarChartHeight` can keep the cells square: an
 * `aspectRatio` alone can't, because the axis space eats into the plot area.
 */
export function ActivityCalendar(props: {
  days: TestActivityDay[] | undefined;
  isAccountPage?: true;
}): JSXElement {
  // the dropdown's displayed value and the year the model actually shows:
  // picking a past year loads the past years first, so the shown calendar
  // only switches once the data is in (no empty flash)
  const [selectedYear, setSelectedYear] = createSignal("current");
  const [activeYear, setActiveYear] = createSignal<number | "current">(
    "current",
  );

  const year = () =>
    props.isAccountPage ? activeYear() : ("current" as const);

  const model = createMemo(() => {
    const days = props.days;
    if (days === undefined) return undefined;

    const window = getActivityWindow(days, year(), firstDayOfTheWeek);
    if (window === undefined) return undefined;

    const rows = getActivityDays(days, window, firstDayOfTheWeek);
    const levels = getActivityLevels(rows.map((it) => it.tests));
    const cells: ActivityCalendarDay[] = rows.map((it, i) => ({
      ...it,
      level: levels[i] ?? 0,
    }));
    const weeks = Math.max(0, ...cells.map((it) => it.week)) + 1;
    return {
      cells,
      weeks,
      months: getActivityMonths(window, firstDayOfTheWeek),
      total: rows.reduce((sum, it) => sum + it.tests, 0),
    };
  });

  // the five level colours from the theme; the legend swatches bind the same
  const levelColors = createMemo(() => activityLevelColors(getTheme()));

  const definition = createMemo(() => {
    const m = model();
    if (m === undefined) return undefined;
    return buildActivityCalendarDefinition(m.cells, {
      months: m.months,
      firstDayOfWeek: firstDayOfTheWeek,
      levelColors: levelColors(),
      focusStroke: getTheme().text,
    });
  });

  // the chart host's measured width, for the square-cell height: the
  // measuring div stays mounted while the model exists, the chart itself
  // waits for the first measurement. The width is applied on the next frame:
  // setting it synchronously inside the ResizeObserver callback resizes the
  // host mid-RO-loop, which trips the browser's benign "ResizeObserver loop
  // completed with undelivered notifications" guard when the page mounts
  const [ref, el] = useRefWithUtils<HTMLElement>();
  const [hostWidth, setHostWidth] = createSignal(0);
  createEffect(
    on(el, (element) => {
      if (element === undefined) return undefined;
      let frame: number | undefined;
      const observer = new ResizeObserver(() => {
        if (frame !== undefined) return;
        frame = requestAnimationFrame(() => {
          frame = undefined;
          setHostWidth(element.native.clientWidth);
        });
      });
      observer.observe(element.native);
      return () => {
        if (frame !== undefined) cancelAnimationFrame(frame);
        observer.disconnect();
      };
    }),
  );

  // a value, not a boolean: the Show children accessor hands back the
  // truthy `when` value, so a compound `a && b > 0` condition would pass
  // `true` where the definition is expected
  const chartReady = createMemo(() => {
    const d = definition();
    return d !== undefined && hostWidth() > 0 ? d : undefined;
  });

  // account page only: the year dropdown triggers the past-years merge; the
  // `days` prop updates reactively through the state
  const onYearChange = async (newVal: { value?: string }[]): Promise<void> => {
    const value = newVal[0]?.value;
    if (value === undefined || value === "current") {
      setActiveYear("current");
      return;
    }
    if (parseInt(value) !== getCurrentYear()) {
      if (!(await loadAllYearsTestActivity())) return;
    }
    setActiveYear(parseInt(value, 10));
  };

  const yearOptions = (): SlimSelectProps["options"] => {
    const startYear =
      getUserData()?.addedAt !== undefined
        ? new Date(getUserData()?.addedAt ?? 0).getFullYear()
        : 2020;
    const currentYear = getCurrentYear();
    const years: SlimSelectProps["options"] = [
      {
        text: "last 12 months",
        value: "current",
      },
    ];
    for (let y = currentYear; y >= startYear; y--) {
      if (
        years.length < 2 ||
        (getSeverConfiguration()?.users.premium.enabled &&
          getUserData()?.isPremium)
      ) {
        years.push({
          text: y.toString(),
          value: y.toString(),
        });
      }
    }
    return years;
  };

  return (
    <Show when={props.days !== undefined}>
      <div class="flex justify-center rounded bg-sub-alt p-4 max-xs:hidden">
        <div class="grid w-full max-w-[80em] grid-cols-1 gap-[1em]">
          <div class="flex items-center gap-4 text-em-sm">
            <Show when={props.isAccountPage}>
              <div class="[&_.ss-main]:border-[0.2em] [&_.ss-main]:border-solid [&_.ss-main]:border-bg">
                <SlimSelect
                  options={yearOptions()}
                  selected={selectedYear()}
                  settings={{ showSearch: false }}
                  onChange={setSelectedYear}
                  events={{ afterChange: onYearChange }}
                />
              </div>
            </Show>
            <div class="text-left text-sub">
              <Show when={model()}>
                {(m) => (
                  <>
                    {m().total} tests
                    <Show when={!props.isAccountPage}> last 12 months</Show>
                  </>
                )}
              </Show>
            </div>
            <div class="ml-auto flex items-center gap-0.5 text-sub">
              <span class="mr-0.5">less</span>
              <For each={levelColors()}>
                {(color) => (
                  <div
                    class="h-[1em] w-[1em] rounded-xs"
                    style={{ background: color }}
                  ></div>
                )}
              </For>
              <span class="ml-0.5">more</span>
            </div>
          </div>
          <Show
            when={model()}
            fallback={<div class="nodata">No data found.</div>}
          >
            {(m) => (
              <div ref={ref}>
                <Show when={chartReady()}>
                  {(def) => (
                    <Chart
                      definition={def()}
                      ariaLabel="Activity calendar"
                      ariaDescription="One square per UTC day, coloured by test count"
                      // the week x weekday grid keeps square cells: the host
                      // height follows the measured width over the explicit
                      // margins
                      height={calendarChartHeight(hostWidth(), m().weeks)}
                      initialWidth={900}
                    />
                  )}
                </Show>
              </div>
            )}
          </Show>
          <div class="text-center text-[0.6em] text-sub">
            Note: All activity data is using UTC time.
          </div>
        </div>
      </div>
    </Show>
  );
}

export const __testing = {
  getActivityWindow,
  getActivityDays,
  getActivityBuckets,
  getActivityLevels,
  getActivityMonths,
  getActivityDayLabel,
  activityLevelColors,
  calendarMargin,
  calendarChartHeight,
  buildActivityCalendarDefinition,
};
