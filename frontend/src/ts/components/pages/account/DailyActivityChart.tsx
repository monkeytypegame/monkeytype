import { TypingSpeedUnit } from "@monkeytype/schemas/configs";
import { roundTo2 } from "@monkeytype/util/numbers";
import {
  defineChart,
  dot,
  lineY,
  linearRegressionY,
  type ChartTooltipRow,
} from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scaleUtc } from "@tanstack/charts/scales/time";
import { Chart } from "@tanstack/charts/solid";
import { tooltip } from "@tanstack/charts/tooltip";
import { TooltipItem } from "chart.js";
import { format as dateFormat } from "date-fns/format";
import { Accessor, createMemo, JSXElement, Show } from "solid-js";

import {
  ResultsQueryState,
  useResultStatsLiveQuery,
} from "../../../collections/results";
import { getConfig } from "../../../config/store";
import { Theme } from "../../../constants/themes";
import { getUseTanstackCharts } from "../../../dev/chart-parity";
import { getTheme } from "../../../theme/state";
import { secondsToString } from "../../../utils/date-and-time";
import {
  formatAccuracy,
  formatPercentage,
  formatTypingSpeed,
} from "../../../utils/format";
import { TypingSpeedUnitSettings } from "../../../utils/typing-speed-units";
import { continuousBarY } from "../../charts/continuous-bar-y";
import AsyncContent from "../../common/AsyncContent";
import { ChartJs } from "../../common/ChartJs";

/**
 * One day of the daily activity chart: the result stats grouped by day,
 * with minutes (the bar channel) precomputed.
 */
export type DailyActivityDay = {
  dayTimestamp: number;
  /** seconds */
  timeTyping: number;
  completed: number;
  restarted: number;
  maxWpm: number;
  avgWpm: number;
  avgAcc: number;
  avgConsistency: number;
};

/**
 * The account page daily activity chart: minutes typed per day (bars, left
 * axis) and average speed per day (line, right axis), with the trendline the
 * old chartjs-plugin-trendline drew over the bars. Renders the Chart.js half
 * by default; the dev-only parity flag (dev/chart-parity) switches to the
 * TanStack implementation.
 */
export function DailyActivityChart(props: {
  queryState: Accessor<ResultsQueryState | undefined>;
  beginAtZero: boolean;
  typingSpeedUnit: TypingSpeedUnitSettings;
}): JSXElement {
  const dataQuery = useResultStatsLiveQuery(() => props.queryState(), {
    groupByDay: true,
  });

  const days = createMemo<DailyActivityDay[]>(() =>
    (dataQuery() ?? []).map((it) => ({
      dayTimestamp: it.dayTimestamp ?? 0,
      timeTyping: it.timeTyping ?? 0,
      completed: it.completed ?? 0,
      restarted: it.restarted ?? 0,
      maxWpm: it.maxWpm ?? 0,
      avgWpm: it.avgWpm ?? 0,
      avgAcc: it.avgAcc ?? 0,
      avgConsistency: it.avgConsistency ?? 0,
    })),
  );

  const definition = createMemo(() =>
    buildDailyActivityChartDefinition(days(), {
      theme: getTheme,
      beginAtZero: props.beginAtZero,
      unitName: getConfig.typingSpeedUnit,
      unit: props.typingSpeedUnit,
    }),
  );

  const formatSpeed = (wpm: number): string =>
    formatTypingSpeed(wpm, { showDecimalPlaces: true });

  return (
    <AsyncContent collections={{ dataQuery }}>
      {({ dataQueryData }) => (
        <div class="h-50">
          <Show
            when={getUseTanstackCharts()}
            fallback={
              // Stepping stone: replaced by the TanStack implementation; removed in S12
              <ChartJs
                name="DailyActivity"
                type="bar"
                data={{
                  labels: dataQueryData().map((it) => it.dayTimestamp),
                  datasets: [
                    {
                      yAxisID: "count",
                      data: dataQueryData().map((it) => it.timeTyping / 60),
                      backgroundColor: getTheme().main,
                      trendlineLinear: {
                        lineStyle: "dotted",
                        width: 2,
                        //@ts-expect-error colorMin and colorMax missing from the type definition
                        colorMin: getTheme().sub,
                        colorMax: getTheme().sub,
                      },
                      order: 3,
                    },
                    {
                      yAxisID: "avgWpm",
                      data: dataQueryData().map((it) =>
                        props.typingSpeedUnit.fromWpm(it.avgWpm),
                      ),
                      borderColor: getTheme().sub,
                      pointBackgroundColor: getTheme().sub,
                      type: "line",
                      order: 2,
                      tension: 0,
                      fill: false,
                    },
                  ],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  hover: {
                    mode: "nearest",
                    intersect: false,
                  },
                  scales: {
                    x: {
                      axis: "x",
                      ticks: {
                        autoSkip: true,
                        autoSkipPadding: 20,
                      },
                      type: "time",
                      time: {
                        unit: "day",
                        displayFormats: {
                          day: "d MMM",
                        },
                      },
                      bounds: "ticks",
                      display: true,
                      title: {
                        display: false,
                        text: "Date",
                      },
                      offset: true,
                    },
                    count: {
                      axis: "y",
                      beginAtZero: true,
                      min: 0,
                      ticks: {
                        autoSkip: true,
                        autoSkipPadding: 20,
                        stepSize: 1,
                      },
                      display: true,
                      title: {
                        display: true,
                        text: "Time typing (minutes)",
                      },
                      grid: { display: false },
                    },
                    avgWpm: {
                      axis: "y",
                      beginAtZero: props.beginAtZero,
                      ticks: {
                        autoSkip: true,
                        autoSkipPadding: 20,
                        stepSize: 10,
                      },
                      display: true,
                      position: "right",
                      title: {
                        display: true,
                        text: `Average ${getConfig.typingSpeedUnit.toUpperCase()}`,
                      },
                      grid: {
                        display: false,
                      },
                    },
                  },
                  plugins: {
                    annotation: {
                      annotations: [],
                    },
                    tooltip: {
                      animation: { duration: 250 },
                      intersect: false,
                      mode: "index",
                      filter: (tooltipItem): boolean => {
                        return tooltipItem.datasetIndex === 0;
                      },

                      callbacks: {
                        title: function (tooltipItem): string {
                          const firstItem = tooltipItem[0] as TooltipItem<
                            "bar" | "line"
                          >;

                          const item = dataQueryData()[firstItem.dataIndex];
                          if (item === undefined) return "unknown";

                          return dateFormat(
                            new Date(item.dayTimestamp as number),
                            "dd MMM yyyy",
                          );
                        },
                        beforeLabel: function (tooltipItem): string {
                          const item = dataQueryData()[tooltipItem.dataIndex];
                          if (item === undefined) return "unknown";

                          return `
Time Typing: ${secondsToString(Math.round(item.timeTyping), true, true)}
Tests Completed: ${item.completed}
Restarts per test: ${roundTo2(item.restarted / item.completed)}
Highest  ${getConfig.typingSpeedUnit.toUpperCase()}: ${formatSpeed(item.maxWpm)}
Average ${getConfig.typingSpeedUnit.toUpperCase()}: ${formatSpeed(item.avgWpm)}
Average Accuracy: ${formatAccuracy(item.avgAcc, { showDecimalPlaces: true })}
Average Consistency: ${formatPercentage(item.avgConsistency, { showDecimalPlaces: true })}
                          `;
                        },
                        label: function (): string {
                          return "";
                        },
                      },
                    },
                  },
                }}
              />
            }
          >
            <Chart
              definition={definition()}
              ariaLabel="Daily activity"
              // responsive per the TanStack guide: no width (the host follows
              // the container; initialWidth seeds the first frame) and a fixed
              // height, like the 200 px wrapper and the canvas it replaces
              height={200}
              initialWidth={640}
            />
          </Show>
        </div>
      )}
    </AsyncContent>
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;
const HALF_DAY_MS = DAY_MS / 2;

/**
 * The TanStack definition of the daily activity chart: the continuous-scale
 * minutes bars (72% of the smallest bar-or-tick gap) over a utc day x scale
 * padded half a day each end (the old `offset: true`) and a count scale
 * pinned to start at zero (the trendline would otherwise drag it below), the
 * average-speed line and dots on a named right scale, and the trendline the
 * old plugin drew over the bars. Pure: asserted in
 * __tests__/components/pages/account/DailyActivityChart.spec.tsx.
 */
export function buildDailyActivityChartDefinition(
  days: readonly DailyActivityDay[],
  options: {
    theme: () => Theme;
    beginAtZero: boolean;
    unitName: TypingSpeedUnit;
    unit: TypingSpeedUnitSettings;
  },
) {
  const { theme, beginAtZero, unitName, unit } = options;
  const UNIT = unitName.toUpperCase();
  const minutes = (it: DailyActivityDay) => it.timeTyping / 60;
  const speed = (it: DailyActivityDay) => unit.fromWpm(it.avgWpm);
  const maxSpeed = Math.max(0, ...days.map((it) => unit.fromWpm(it.avgWpm)));
  const maxMinutes = Math.max(0, ...days.map(minutes));
  const formatDay = (value: Date) => dateFormat(value, "d MMM");
  const day = (it: DailyActivityDay) => new Date(it.dayTimestamp);
  const firstTs =
    days.length > 0 ? Math.min(...days.map((it) => it.dayTimestamp)) : 0;
  const lastTs =
    days.length > 0 ? Math.max(...days.map((it) => it.dayTimestamp)) : 0;
  const daySpan = Math.max(1, Math.round((lastTs - firstTs) / DAY_MS));

  return defineChart({
    marks: [
      decorative(
        lineY(days, {
          id: "speed",
          x: day,
          y: speed,
          yScale: "avgWpm",
          stroke: theme().sub,
          strokeWidth: 3,
        }),
      ),
      dot(days, {
        id: "speed-points",
        x: day,
        y: speed,
        yScale: "avgWpm",
        fill: theme().sub,
        r: 3,
      }),
      continuousBarY(days, {
        id: "minutes",
        x: day,
        y: minutes,
        fill: theme().main,
      }),
      ...(days.length > 1
        ? [
            decorative(
              linearRegressionY(days, {
                id: "trend",
                x: day,
                y: minutes,
                stroke: theme().sub,
                strokeWidth: 2,
                strokeDasharray: "3 3",
                ci: 0,
              }),
            ),
          ]
        : []),
    ],
    scales: {
      x: {
        scale: () => scaleUtc(),
        // the old offset: true: half a day each side so the edge bars sit
        // inside the plot
        ...(days.length > 0
          ? {
              viewport: {
                domain: [
                  new Date(firstTs - HALF_DAY_MS),
                  new Date(lastTs + HALF_DAY_MS),
                ],
              },
            }
          : {}),
        grid: true,
        axis: {
          ticks: {
            // day-grained like the old unit: "day" (the utc scale drops to
            // sub-day steps on short domains), thinning to 8 like the old
            // autoSkip on long ones
            count: Math.min(8, daySpan),
            format: (value: Date) => formatDay(value),
          },
        },
      },
      y: {
        channel: "y",
        scale: () => scaleLinear(),
        nice: true,
        // Pinned to [0, max minutes], like the old count axis' min: 0.
        // linearRegressionY's fitted line feeds this scale's domain
        // (chartjs-plugin-trendline only drew, it never moved the axis), so
        // when activity falls over time the fit ends below zero and nice
        // rounds the floor down to eg. -100. The viewport keeps the floor at
        // 0 and clips the trendline there. Skipped when every day is 0: the
        // library rejects a [0, 0] viewport.
        ...(maxMinutes > 0 ? { viewport: { domain: [0, maxMinutes] } } : {}),
        grid: false,
        axis: {
          label: "Time typing (minutes)",
        },
      },
      avgWpm: {
        channel: "y",
        side: "right",
        scale: () => scaleLinear(),
        nice: true,
        ...(beginAtZero && maxSpeed > 0
          ? { viewport: { domain: [0, maxSpeed] } }
          : {}),
        grid: false,
        axis: {
          label: `Average ${UNIT}`,
        },
      },
    },
    tooltip: {
      use: tooltip,
      content: (
        points,
      ): {
        title?: string;
        rows: ChartTooltipRow[];
      } => {
        const point = points[0];
        if (!point) return { rows: [] };
        const it = point.datum;
        const formatSpeed = (wpm: number): string =>
          formatTypingSpeed(wpm, { showDecimalPlaces: true });
        return {
          title: dateFormat(new Date(it.dayTimestamp), "dd MMM yyyy"),
          rows: [
            {
              label: "Time Typing",
              value: secondsToString(Math.round(it.timeTyping), true, true),
            },
            { label: "Tests Completed", value: it.completed.toString() },
            {
              label: "Restarts per test",
              value: roundTo2(it.restarted / it.completed).toString(),
            },
            {
              label: `Highest ${UNIT}`,
              value: formatSpeed(it.maxWpm),
            },
            {
              label: `Average ${UNIT}`,
              value: formatSpeed(it.avgWpm),
            },
            {
              label: "Average Accuracy",
              value: formatAccuracy(it.avgAcc, { showDecimalPlaces: true }),
            },
            {
              label: "Average Consistency",
              value: formatPercentage(it.avgConsistency, {
                showDecimalPlaces: true,
              }),
            },
          ],
        };
      },
    },
    focus: "group-x",
  });
}
