import { TypingSpeedUnit } from "@monkeytype/schemas/configs";
import { ChartData } from "@monkeytype/schemas/results";
import {
  defineChart,
  dot,
  lineY,
  type ChartTooltipRow,
} from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { Chart } from "@tanstack/charts/solid";
import { tooltip } from "@tanstack/charts/tooltip";
import { useQuery } from "@tanstack/solid-query";
import { createMemo, JSXElement, Show } from "solid-js";

import { getSingleResultQueryOptions } from "../../../collections/results";
import { getConfig } from "../../../config/store";
import { Theme } from "../../../constants/themes";
import { getUseTanstackCharts } from "../../../dev/chart-parity";
import { isModalOpen } from "../../../states/modals";
import { getTheme } from "../../../theme/state";
import {
  get as getTypingSpeedUnit,
  TypingSpeedUnitSettings,
} from "../../../utils/typing-speed-units";
import {
  AXIS_LIBRARY_TICK_STUBS_OFF,
  axisTickStubs,
  wholeErrorTicks,
  wholeTwentyTicks,
} from "../../charts/axis-tick-stubs";
import { createCurve } from "../../charts/curves";
import { errorCross } from "../../charts/error-cross";
import { AnimatedModal } from "../../common/AnimatedModal";
import AsyncContent from "../../common/AsyncContent";
import { ChartJs } from "../../common/ChartJs";

const speedCurve = createCurve();

/**
 * One second of the mini result chart: the per-second speeds, preconverted
 * to the configured unit, plus the error count.
 */
export type MiniResultRow = {
  /** 1-based second, the old x labels */
  second: number;
  wpm: number;
  burst: number;
  err: number;
};

/**
 * The result mini chart (tanstack-charts S6): the per-second wpm and burst
 * lines on a left speed scale and the error crosses on a right scale, as
 * shown in the result's mini chart modal. Renders the Chart.js half by
 * default; the dev-only parity flag (dev/chart-parity) switches to the
 * TanStack implementation.
 */
export function MiniResultChart(props: { resultId: string }): JSXElement {
  const query = useQuery(() => ({
    ...getSingleResultQueryOptions(props.resultId),
    enabled: isModalOpen("MiniResultChartModal"),
  }));

  const beginAtZero = createMemo(() => getConfig.startGraphsAtZero);
  const typingSpeedUnit = createMemo(() =>
    getTypingSpeedUnit(getConfig.typingSpeedUnit),
  );
  const unitName = createMemo(() => getConfig.typingSpeedUnit);

  return (
    <AnimatedModal id="MiniResultChartModal" modalClass="max-w-300">
      <AsyncContent queries={{ query }}>
        {({ queryData }) => {
          const data = queryData().chartData as ChartData;

          return (
            <div class="h-60 w-full">
              <Show
                when={getUseTanstackCharts()}
                fallback={
                  // Stepping stone: replaced by the TanStack implementation; removed in S12
                  <ChartJs
                    name="MiniResult"
                    type="line"
                    data={{
                      labels: data.wpm.map((_, index) =>
                        (index + 1).toString(),
                      ),
                      datasets: [
                        {
                          label: "wpm",
                          data: data.wpm.map((it) =>
                            typingSpeedUnit().fromWpm(it),
                          ),
                          borderWidth: 3,
                          yAxisID: "wpm",
                          order: 2,
                          pointRadius: 1,
                          fill: false,
                          borderColor: getTheme().main,
                          backgroundColor: getTheme().main,
                        },
                        {
                          label: "burst",
                          data: data.burst.map((it) =>
                            typingSpeedUnit().fromWpm(it),
                          ),
                          borderWidth: 3,
                          yAxisID: "wpm",
                          order: 3,
                          pointRadius: 1,
                          fill: false,
                          borderColor: getTheme().sub,
                          backgroundColor: getTheme().sub,
                        },
                        {
                          label: "errors",
                          data: data.err,
                          pointBorderColor: getTheme().error,
                          backgroundColor: getTheme().error,
                          borderWidth: 2,
                          order: 1,
                          yAxisID: "error",
                          type: "scatter",
                          pointStyle: "crossRot",
                          pointRadius: function (context): number {
                            const index = context.dataIndex;
                            const value = context.dataset.data[index] as number;
                            return (value ?? 0) <= 0 ? 0 : 3;
                          },
                          pointHoverRadius: function (context): number {
                            const index = context.dataIndex;
                            const value = context.dataset.data[index] as number;
                            return (value ?? 0) <= 0 ? 0 : 5;
                          },
                        },
                      ],
                    }}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      scales: {
                        x: {
                          axis: "x",
                          ticks: {
                            autoSkip: true,
                            autoSkipPadding: 20,
                          },
                          display: true,
                          title: {
                            display: false,
                            text: "Seconds",
                          },
                        },
                        wpm: {
                          axis: "y",
                          display: true,
                          title: {
                            display: true,
                            text: typingSpeedUnit().fullUnitString,
                          },
                          beginAtZero: beginAtZero(),
                          ticks: {
                            autoSkip: true,
                            autoSkipPadding: 20,
                          },
                          grid: {
                            display: true,
                          },
                        },
                        error: {
                          display: true,
                          position: "right",
                          title: {
                            display: true,
                            text: "Errors",
                          },
                          beginAtZero: beginAtZero(),
                          ticks: {
                            precision: 0,
                            autoSkip: true,
                            autoSkipPadding: 20,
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
                          mode: "index",
                          intersect: false,
                        },
                      },
                    }}
                  />
                }
              >
                <Chart
                  definition={buildMiniResultChartDefinition(data, {
                    theme: getTheme,
                    beginAtZero: beginAtZero(),
                    unitName: unitName(),
                    unit: typingSpeedUnit(),
                  })}
                  ariaLabel="Result speed and errors"
                  // responsive per the TanStack guide: no width (the host
                  // follows the modal; initialWidth seeds the first frame) and
                  // a fixed height, like the h-60 wrapper
                  height={240}
                  initialWidth={640}
                />
              </Show>
            </div>
          );
        }}
      </AsyncContent>
    </AnimatedModal>
  );
}

/**
 * The TanStack definition of the mini result chart: the wpm and burst lines
 * with their dots on a left speed scale, the error crosses on a right scale,
 * and a per-second tooltip over all three series. Follows the result chart's
 * approach (ResultChart.tsx): the speed scale is pinned to whole-20s bounds
 * with at most 5 ticks, the error scale to [0, maxErr] with at most 5 whole
 * ticks (hidden axis when every count is zero), and the axis tick stubs paint
 * under the marks. Pure: asserted in
 * __tests__/components/pages/account/MiniResultChart.spec.tsx.
 */
export function buildMiniResultChartDefinition(
  chartData: ChartData,
  options: {
    theme: () => Theme;
    beginAtZero: boolean;
    unitName: TypingSpeedUnit;
    unit: TypingSpeedUnitSettings;
  },
) {
  const { theme, beginAtZero, unitName, unit } = options;
  const rows = chartData.wpm.map((wpm, index): MiniResultRow => ({
    second: index + 1,
    wpm: unit.fromWpm(wpm),
    burst: unit.fromWpm(chartData.burst[index] ?? 0),
    err: chartData.err[index] ?? 0,
  }));

  const second = (it: MiniResultRow) => it.second;
  const maxErr = Math.max(0, ...rows.map((it) => it.err));
  // the result chart's approach: both speed scale bounds are whole-20s tick
  // values - the max rounds up to the next one above the data, the min down
  // (the floor pinned at zero when the graph starts at zero)
  const maxSpeed =
    Math.ceil(
      Math.max(0, ...rows.map((it) => Math.max(it.wpm, it.burst))) / 20,
    ) * 20;
  const minSpeed = beginAtZero
    ? 0
    : rows.length > 0
      ? Math.floor(Math.min(...rows.flatMap((it) => [it.wpm, it.burst])) / 20) *
        20
      : 0;
  // the empty-result domain: keep the library's linear scale valid
  const speedDomain: [number, number] =
    rows.length > 0 && maxSpeed >= minSpeed ? [minSpeed, maxSpeed] : [0, 1];
  // a configured scale instance (not a factory): the library infers a
  // factory's domain from the channel values and would drop the pinned bounds
  const speedScale = scaleLinear().domain(speedDomain);
  const errScale = scaleLinear().domain([0, maxErr]);
  // at most 5 wpm ticks: whole 20s from the scale floor to its ceiling,
  // thinned by a multiple-of-20 step until the range fits
  const wpmTicks =
    maxSpeed >= minSpeed ? wholeTwentyTicks(minSpeed, maxSpeed) : undefined;

  return defineChart({
    marks: [
      // the axes' tick stubs first, under every dataset like Chart.js ticks:
      // the library paints its own above the marks, crossing a line along the
      // plot edge (eg. wpm at 0)
      axisTickStubs({ scale: "x", side: "bottom" }),
      axisTickStubs({ scale: "wpm", side: "left" }),
      maxErr > 0 ? axisTickStubs({ scale: "error", side: "right" }) : null,
      // the old draw order, back to front: burst (3) under wpm (2) under the
      // error crosses (1); the scene paints marks in array order
      decorative(
        lineY(rows, {
          id: "burst",
          x: second,
          y: (it) => it.burst,
          yScale: "wpm",
          stroke: theme().sub,
          strokeWidth: 3,
          curve: speedCurve,
        }),
      ),
      dot(rows, {
        id: "burst-points",
        x: second,
        y: (it) => it.burst,
        yScale: "wpm",
        fill: theme().sub,
        r: 3,
      }),
      decorative(
        lineY(rows, {
          id: "wpm",
          x: second,
          y: (it) => it.wpm,
          yScale: "wpm",
          stroke: theme().main,
          strokeWidth: 3,
          curve: speedCurve,
        }),
      ),
      dot(rows, {
        id: "wpm-points",
        x: second,
        y: (it) => it.wpm,
        yScale: "wpm",
        fill: theme().main,
        r: 3,
      }),
      decorative(
        errorCross(rows, {
          id: "errors",
          x: second,
          y: (it) => it.err,
          yScale: "error",
          color: theme().error,
          size: 4,
          strokeWidth: 2,
        }),
      ),
    ].filter((it) => it !== null),
    scales: {
      x: {
        scale: () => scaleLinear(),
        grid: true,
        // no axis line, like the y scales: the scene paints the axes above
        // the marks
        axis: { line: false, ticks: AXIS_LIBRARY_TICK_STUBS_OFF },
      },
      // no mark binds the reserved y scale: the named scales own every
      // vertical channel, like the result chart
      y: null,
      wpm: {
        channel: "y",
        side: "left",
        scale: speedScale,
        grid: true,
        axis: {
          label: unit.fullUnitString,
          // the scene paints the axes above the marks: the axis line would
          // bisect the edge error crosses, so the y-axis lines stay hidden
          line: false,
          ticks: AXIS_LIBRARY_TICK_STUBS_OFF,
          ...(wpmTicks === undefined
            ? {}
            : {
                ticks: {
                  ...AXIS_LIBRARY_TICK_STUBS_OFF,
                  values: wpmTicks,
                  format: (value) => String(value),
                },
              }),
        },
      },
      error: {
        channel: "y",
        side: "right",
        scale: errScale,
        // the old scale drew no grid
        grid: false,
        // the error scale hides entirely when every error count is zero
        // (the crosses are invisible there anyway)
        axis:
          maxErr > 0
            ? {
                label: "Errors",
                // no axis line: it would bisect the edge error crosses
                line: false,
                // whole counts only, thinned to at most 5 ticks; the explicit
                // format keeps the labels whole too (the default tickFormat
                // would print "0.0" with few candidates)
                ticks: {
                  ...AXIS_LIBRARY_TICK_STUBS_OFF,
                  values: wholeErrorTicks(maxErr),
                  format: (value) => String(value),
                },
              }
            : false,
      },
    },
    focus: "group-x",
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
        return {
          title: String(it.second),
          rows: [
            {
              label: "errors:",
              value: it.err.toString(),
              color: theme().error,
            },
            {
              label: `${unitName}:`,
              value: it.wpm.toString(),
              color: theme().main,
            },
            {
              label: "burst:",
              value: it.burst.toString(),
              color: theme().sub,
            },
          ],
        };
      },
    },
  });
}
