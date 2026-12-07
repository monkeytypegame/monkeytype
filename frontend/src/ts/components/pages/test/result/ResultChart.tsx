import type { AnnotationOptions } from "chartjs-plugin-annotation";

import { getFunbox } from "@monkeytype/funbox";
import { TypingSpeedUnit } from "@monkeytype/schemas/configs";
import { roundTo2 } from "@monkeytype/util/numbers";
import {
  areaY,
  defineChart,
  dot,
  lineY,
  ruleY,
  text,
  type ChartTooltipRow,
  type TextAnchor,
} from "@tanstack/charts";
import { d3Curve } from "@tanstack/charts/d3/shape";
import { decorative } from "@tanstack/charts/mark/decorative";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scalePoint } from "@tanstack/charts/scales/point";
import { Chart } from "@tanstack/charts/solid";
import { tooltip } from "@tanstack/charts/tooltip";
import {
  Chart as ChartJsChart,
  type ChartData as ChartJsData,
  type ChartOptions,
  type ScriptableContext,
  type TooltipItem,
} from "chart.js";
import { curveMonotoneX } from "d3-shape";
import {
  createMemo,
  createSignal,
  For,
  JSXElement,
  Show,
  untrack,
} from "solid-js";
import { z } from "zod";

import { isAuthenticated } from "../../../../auth/state";
import { labelBadge } from "../../../../components/charts/label-badge";
import { setConfig } from "../../../../config/setters";
import { getConfig } from "../../../../config/store";
import { Theme } from "../../../../constants/themes";
import { getUseTanstackCharts } from "../../../../dev/chart-parity";
import { createLocalStorageSignal } from "../../../../hooks/createLocalStorageSignal";
import { getTag } from "../../../../queries/tags";
import { getLocalPB } from "../../../../queries/user";
import { showSuccessNotification } from "../../../../states/notifications";
import { getSmoothedBurst, resultState } from "../../../../states/result";
import { CompletedResult } from "../../../../states/test";
import {
  getRawHistory,
  getTimerBoundaryLabels,
  getWordIndexesForSecond,
} from "../../../../test/engine/events/stats";
import { EventLog } from "../../../../test/engine/events/types";
import { getResultData } from "../../../../test/engine/state";
import { get as getFunboxes } from "../../../../test/funbox/list";
import { getTheme } from "../../../../theme/state";
import { FaSolidIcon } from "../../../../types/font-awesome";
import {
  lastElementFromArray,
  smoothWithValueWindow,
} from "../../../../utils/arrays";
import { cn } from "../../../../utils/cn";
import { blendTwoHexColors } from "../../../../utils/colors";
import {
  get as getTypingSpeedUnit,
  TypingSpeedUnitSettings,
} from "../../../../utils/typing-speed-units";
import {
  AXIS_TICK_STUB_SIZE,
  axisTickStubs,
} from "../../../charts/axis-tick-stubs";
import { errorCross } from "../../../charts/error-cross";
import { Button } from "../../../common/Button";
import { ChartJs } from "../../../common/ChartJs";
import { Fa } from "../../../common/Fa";
import * as ResultWordHighlight from "./result-word-highlight";

type ChartData = {
  labels: string[];
  wpm: number[];
  raw: number[];
  burst: number[];
  err: number[];
};

const fakeChartData = {
  wpm: [
    108, 120, 116, 114, 113, 120, 118, 121, 119, 120, 116, 118, 113, 110, 108,
    110, 107, 107, 108, 109, 110, 112, 114, 112, 111, 109, 110, 108, 108, 109,
  ],
  raw: [
    108, 120, 116, 114, 113, 120, 123, 127, 131, 131, 131, 132, 130, 133, 134,
    134, 131, 129, 129, 128, 129, 130, 131, 129, 129, 127, 127, 128, 127, 127,
  ],
  burst: [
    108, 132, 108, 108, 108, 156, 144, 156, 156, 132, 132, 144, 108, 168, 156,
    132, 96, 108, 120, 120, 144, 156, 144, 84, 132, 84, 132, 156, 108, 120,
  ],
  err: [
    0, 0, 0, 0, 0, 0, 3, 1, 3, 0, 5, 0, 3, 5, 4, 0, 2, 0, 0, 0, 0, 0, 0, 1, 2,
    1, 0, 4, 0, 0,
  ],
};

function buildChartData(
  result: CompletedResult,
  eventLog: EventLog | null,
  unit: TypingSpeedUnitSettings,
  smoothBurst: boolean,
  fake: boolean,
): ChartData {
  const convert = (values: number[]): number[] =>
    values.map((a) => roundTo2(unit.fromWpm(a)));

  if (fake) {
    return {
      labels: fakeChartData.wpm.map((_, i) => (i + 1).toString()),
      wpm: convert(fakeChartData.wpm),
      raw: convert(fakeChartData.raw),
      burst: convert(fakeChartData.burst),
      err: fakeChartData.err,
    };
  }

  if (result.chartData === "toolong" || eventLog === null) {
    return { labels: [], wpm: [], raw: [], burst: [], err: [] };
  }

  const valueWindow = Math.max(...result.chartData.burst) * 0.25;
  return {
    labels: getTimerBoundaryLabels(eventLog, false),
    wpm: convert(result.chartData.wpm),
    raw: convert(getRawHistory(eventLog)),
    burst: convert(
      smoothWithValueWindow(
        result.chartData.burst,
        1,
        smoothBurst ? valueWindow : 0,
      ),
    ),
    err: result.chartData.err,
  };
}

/**
 * One PB/tag annotation line, renderer-neutral: the value on the wpm scale,
 * the label content, and where the label sits (the Chart.js label position).
 * Both renderer halves derive their annotation/label marks from these rows.
 */
type ResultPbLine = {
  id: string;
  value: number;
  content: string;
  /** The label position: the Chart.js LabelPosition subset both renderers use. */
  position: "start" | "center" | "end";
  /** Horizontal shift of the label from its edge (the Chart.js xAdjust). */
  xAdjust: number;
  visible: boolean;
};

/** The Chart.js annotation options for one PB line row (removed in S12). */
function pbAnnotation(
  line: ResultPbLine,
  theme: Theme,
  fontFamily: string,
): AnnotationOptions<"line"> {
  return {
    display: line.visible,
    type: "line",
    id: line.id,
    scaleID: "wpm",
    value: line.value,
    borderColor: `${theme.sub}55`,
    borderWidth: 1,
    label: {
      backgroundColor: theme.sub,
      font: {
        family: fontFamily,
        size: 11,
        style: "normal",
        weight: ChartJsChart.defaults.font.weight as string,
        lineHeight: ChartJsChart.defaults.font.lineHeight as number,
      },
      color: theme.bg,
      padding: 3,
      borderRadius: 3,
      position: line.position,
      xAdjust: line.xAdjust,
      content: line.content,
      display: true,
    },
  };
}

function getLocalPbWpm(result: CompletedResult): number {
  const localPb = getLocalPB(
    result.mode,
    result.mode2,
    result.punctuation,
    result.numbers,
    result.language,
    result.difficulty,
    result.lazyMode,
    getFunbox(result.funbox),
  );
  return localPb?.wpm ?? 0;
}

function buildPbLines(
  localPbWpm: number,
  unit: TypingSpeedUnitSettings,
  tagPbs: { name: string; pb: number }[],
): ResultPbLine[] {
  const lines: ResultPbLine[] = [];

  if (localPbWpm !== 0) {
    const value = roundTo2(unit.fromWpm(localPbWpm));
    lines.push({
      id: "lpb",
      value,
      content: ` PB: ${value.toFixed(2)} `,
      position: "center",
      xAdjust: 0,
      visible: true,
    });
  }

  tagPbs.forEach((tag, i) => {
    const value = unit.fromWpm(tag.pb);
    const start = i % 2 === 0;
    lines.push({
      id: "tpb",
      value,
      content: `${tag.name} PB: ${roundTo2(value).toFixed(2)}`,
      position: start ? "start" : "end",
      xAdjust: start ? 15 : -15,
      visible: true,
    });
  });

  return lines;
}

function getMinMax(
  data: ChartData,
  vis: ChartDataVisibility,
  pbLines: ResultPbLine[],
  unit: TypingSpeedUnitSettings,
  startAtZero: boolean,
): { min: number; max: number } {
  const values = [
    ...data.wpm,
    ...(vis.burst ? data.burst : []),
    ...(vis.raw ? data.raw : []),
  ];

  let max = Math.max(...values);

  const lineValues = pbLines
    .filter((line) => line.visible)
    .map((line) => line.value);
  if (lineValues.length > 0) {
    const maxLine = Math.max(...lineValues);
    const range = unit.fromWpm(20);
    if (max >= maxLine - range && max <= maxLine + range) {
      max = Math.round(maxLine + range);
    }
  }
  // the wpm ticks are whole 20s: the max rounds up to the next one above
  // the data, the min down (so both scale bounds are tick values)
  max = Math.ceil(max / 20) * 20;

  // round down to nearest multiple of 20
  const min = startAtZero ? 0 : Math.floor(Math.min(...values) / 20) * 20;
  return { min, max };
}

/** The funbox label content (the names, with their result extras). */
function getFunboxLabelContent(result: CompletedResult): string | undefined {
  if (result.funbox.length === 0) return undefined;
  return getFunboxes(result.funbox)
    .map((fb) => {
      const extra = fb.functions?.getResultContent?.();
      return extra !== undefined ? `${fb.name}(${extra})` : fb.name;
    })
    .join(" ");
}

/** The Chart.js annotation for the funbox label (removed in S12). */
function funboxAnnotation(
  content: string,
  min: number,
  theme: Theme,
  fontFamily: string,
): AnnotationOptions<"line"> {
  return {
    display: true,
    id: "funbox-label",
    type: "line",
    scaleID: "wpm",
    value: min,
    borderColor: "transparent",
    borderWidth: 1,
    borderDash: [2, 2],
    label: {
      backgroundColor: "transparent",
      font: {
        family: fontFamily,
        size: 11,
        style: "normal",
        weight: ChartJsChart.defaults.font.weight as string,
        lineHeight: ChartJsChart.defaults.font.lineHeight as number,
      },
      color: theme.sub,
      padding: 3,
      borderRadius: 3,
      position: "start",
      display: true,
      content,
    },
  };
}

type LegendItem = {
  id: keyof ChartDataVisibility;
  text: string;
  icon?: FaSolidIcon;
  line?: "solid" | "dashed";
  legendColor: string;
  visible?: () => boolean;
};

const hasTagPbLines = (): boolean =>
  resultState.tags.some((tag) => tag.chartPb !== undefined);

const legend: LegendItem[] = [
  {
    id: "pbLine",
    text: "pb",
    icon: "fa-crown",
    legendColor: "[--legend-color:var(--sub-color)]",
    visible: () => isAuthenticated(),
  },
  {
    id: "tagPbLine",
    text: "tag pb",
    icon: "fa-tag",
    legendColor: "[--legend-color:var(--sub-color)]",
    visible: () => isAuthenticated() && hasTagPbLines(),
  },
  {
    id: "raw",
    text: "raw",
    line: "dashed",
    legendColor: "[--legend-color:var(--color-main)]",
  },
  {
    id: "burst",
    text: "burst",
    line: "solid",
    legendColor: "[--legend-color:var(--sub-color)]",
  },
  {
    id: "errors",
    text: "errors",
    icon: "fa-times",
    legendColor: "[--legend-color:var(--color-error)]",
  },
];

type ChartDataVisibility = {
  raw: boolean;
  burst: boolean;
  errors: boolean;
  pbLine: boolean;
  tagPbLine: boolean;
};

const [getChartDataVisibility, setChartDataVisibility] =
  createLocalStorageSignal<ChartDataVisibility>({
    key: "resultChartDataVisibility",
    schema: z
      .object({
        raw: z.boolean(),
        burst: z.boolean(),
        errors: z.boolean(),
        pbLine: z.boolean(),
        tagPbLine: z.boolean(),
      })
      .strict(),
    fallback: {
      raw: true,
      burst: true,
      errors: true,
      pbLine: true,
      tagPbLine: true,
    },
  });

const [isFakeChartData, setFakeChartData] = createSignal(false);

// dev helper
export function toggleFakeChartData(): void {
  setFakeChartData((fake) => !fake);
  showSuccessNotification(isFakeChartData() ? "on" : "off");
}

let prevTooltipItem: TooltipItem<"line" | "scatter"> | undefined;

function highlightWordsForTooltip(ti: TooltipItem<"line" | "scatter">): string {
  if (prevTooltipItem === ti) return "";
  const eventLog = getResultData()?.eventLog;
  if (eventLog === undefined) return "";

  prevTooltipItem = ti;
  try {
    const keypressIndex = Math.round(parseFloat(ti.label)) - 1;
    const unique = [
      ...new Set(getWordIndexesForSecond(eventLog, keypressIndex)),
    ];
    const first = unique[0];
    const last = lastElementFromArray(unique);
    if (first === undefined || last === undefined) return "";
    void ResultWordHighlight.highlightWordsInRange(first, last);
  } catch {}
  return "";
}

function errorPointRadius(size: number) {
  return (context: ScriptableContext<"line" | "scatter">): number => {
    const value = context.dataset.data[context.dataIndex] as number;
    return (value ?? 0) <= 0 ? 0 : size;
  };
}

type ChartConfig = {
  data: ChartJsData<"line" | "scatter", number[], string>;
  options: ChartOptions<"line" | "scatter">;
};

function buildChartConfig(
  data: ChartData,
  vis: ChartDataVisibility,
  annotations: AnnotationOptions<"line">[],
  min: number,
  max: number,
  unit: TypingSpeedUnitSettings,
  theme: Theme,
): ChartConfig {
  const rawColor = `${theme.main}99`;
  const burstFill = blendTwoHexColors(theme.subAlt, `${theme.subAlt}00`, 0.5);
  // the error scale only shows once an error is actually plotted
  const hasErrors = data.err.some((it) => it > 0);

  return {
    data: {
      labels: data.labels,
      datasets: [
        {
          //@ts-expect-error the type is defined incorrectly, have to ignore the error
          clip: false,
          label: getConfig.typingSpeedUnit,
          data: data.wpm,
          borderColor: theme.main,
          backgroundColor: "transparent",
          pointBackgroundColor: theme.main,
          pointBorderColor: theme.main,
          borderWidth: 3,
          yAxisID: "wpm",
          order: 2,
          pointRadius: 1,
        },
        {
          //@ts-expect-error the type is defined incorrectly, have to ignore the error
          clip: false,
          label: "raw",
          data: data.raw,
          hidden: !vis.raw,
          borderColor: rawColor,
          backgroundColor: "transparent",
          pointBackgroundColor: rawColor,
          pointBorderColor: rawColor,
          borderWidth: 2,
          yAxisID: "wpm",
          borderDash: [8, 8],
          order: 3,
          pointRadius: 0,
        },
        {
          //@ts-expect-error the type is defined incorrectly, have to ignore the error
          clip: false,
          label: "errors",
          data: data.err,
          hidden: !vis.errors,
          borderColor: theme.error,
          backgroundColor: theme.error,
          pointBackgroundColor: theme.error,
          pointBorderColor: theme.error,
          borderWidth: 2,
          order: 1,
          yAxisID: "error",
          type: "scatter",
          pointStyle: "crossRot",
          pointRadius: errorPointRadius(3),
          pointHoverRadius: errorPointRadius(5),
        },
        {
          //@ts-expect-error the type is defined incorrectly, have to ignore the error
          clip: false,
          label: "burst",
          data: data.burst,
          hidden: !vis.burst,
          borderColor: theme.sub,
          backgroundColor: burstFill,
          pointBackgroundColor: theme.sub,
          pointBorderColor: theme.sub,
          borderWidth: 3,
          yAxisID: "wpm",
          order: 4,
          pointRadius: 1,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          axis: "x",
          ticks: { autoSkip: true, autoSkipPadding: 20 },
          display: true,
          title: { display: false, text: "Seconds" },
        },
        wpm: {
          axis: "y",
          display: true,
          title: { display: true, text: unit.fullUnitString },
          beginAtZero: true,
          min,
          max,
          // whole 20s, like the TanStack half's explicit tick values
          ticks: { autoSkip: true, autoSkipPadding: 20, stepSize: 20 },
          grid: { display: true },
        },
        raw: {
          axis: "y",
          display: false,
          title: { display: true, text: "Raw Words per Minute" },
          beginAtZero: true,
          min,
          max,
          ticks: { autoSkip: true, autoSkipPadding: 20 },
          grid: { display: false },
        },
        burst: {
          axis: "y",
          display: false,
          title: { display: true, text: "Burst Words per Minute" },
          beginAtZero: true,
          min,
          max,
          ticks: { autoSkip: true, autoSkipPadding: 20 },
          grid: { display: false },
        },
        error: {
          axis: "y",
          display: hasErrors,
          position: "right",
          title: { display: true, text: "Errors" },
          beginAtZero: true,
          max: Math.max(...data.err),
          ticks: { precision: 0, autoSkip: true, autoSkipPadding: 20 },
          grid: { display: false },
        },
      },
      plugins: {
        annotation: { annotations },
        tooltip: {
          animation: { duration: 250 },
          mode: "index",
          intersect: false,
          callbacks: { afterLabel: highlightWordsForTooltip },
        },
      },
    },
  };
}

/** One second of the result chart: the per-second series on the shared x. */
type ResultChartRow = {
  /** The timer-boundary label: the x position and the tooltip title. */
  label: string;
  wpm: number;
  raw: number;
  burst: number;
  err: number;
};

type ResultChartDefinitionOptions = {
  theme: Theme;
  vis: ChartDataVisibility;
  pbLines: ResultPbLine[];
  funboxContent: string | undefined;
  min: number;
  max: number;
  unitName: TypingSpeedUnit;
  unit: TypingSpeedUnitSettings;
};

/** One annotation label: where it sits and how it is aligned. */
type ResultLabelRow = {
  x: string | undefined;
  y: number;
  text: string;
  anchor: TextAnchor;
  dx: number;
};

// monotone never overshoots the data, so nothing paints below the scale floor
// and the speed marks need no clipping (the line at the floor keeps its full
// stroke, like the Chart.js half's clip: false datasets)
const resultSpeedCurve = d3Curve(curveMonotoneX);

/**
 * The TanStack definition of the result chart: the wpm line with its dots,
 * the dashed raw line and the filled burst area on the left speed scales,
 * the error crosses on the right scale, and the PB/funbox annotation lines
 * as plain-text labels (the badge background is the recorded deviation).
 * The wpm, raw and burst marks share one left domain (the Chart.js half
 * stacks three scales with the same bounds); the x is a point scale over the
 * timer-boundary labels, the category equivalent. Pure: asserted in
 * __tests__/components/pages/test/result/ResultChart.spec.tsx.
 */
function buildResultChartDefinition(
  data: ChartData,
  options: ResultChartDefinitionOptions,
) {
  const { theme, vis, pbLines, funboxContent, min, max, unitName, unit } =
    options;
  const rows: ResultChartRow[] = data.labels.map((label, index) => ({
    label,
    wpm: data.wpm[index] ?? 0,
    raw: data.raw[index] ?? 0,
    burst: data.burst[index] ?? 0,
    err: data.err[index] ?? 0,
  }));
  const labels = data.labels;
  const burstFill = blendTwoHexColors(theme.subAlt, `${theme.subAlt}00`, 0.5);
  const maxErr = Math.max(0, ...rows.map((it) => it.err));
  // the Chart.js half clips annotation lines outside the scale to the chart
  // area; the scene's margin solver instead reserves space for every
  // layoutLabel it is given, so an out-of-domain PB badge (a local PB far
  // above the test's max) would collapse the plot. Drop those rows to match
  // the clipping
  const visiblePbLines = pbLines.filter(
    (it) =>
      it.visible &&
      (!Number.isFinite(min) ||
        !Number.isFinite(max) ||
        (it.value >= min && it.value <= max)),
  );

  // the annotation labels sit on the line's edge: start/end at the first/last
  // label (shifted by the Chart.js xAdjust), centered at the middle one
  const firstLabel = labels[0];
  const lastLabel = labels[labels.length - 1];
  const middleLabel = labels[Math.floor(labels.length / 2)];
  const labelRows: ResultLabelRow[] = visiblePbLines.map((line) => ({
    x:
      line.position === "start"
        ? firstLabel
        : line.position === "end"
          ? lastLabel
          : middleLabel,
    y: line.value,
    text: line.content.trim(),
    anchor: line.position === "center" ? "middle" : line.position,
    dx: line.xAdjust,
  }));
  // the funbox label hugs the scale floor, at the left edge. Chart.js paints
  // it without a badge (`backgroundColor: "transparent"`), so it stays plain
  // text: its own mark, not the badge's
  const funboxLabelRows: ResultLabelRow[] =
    funboxContent !== undefined && labels.length > 0
      ? [{ x: firstLabel, y: min, text: funboxContent, anchor: "start", dx: 0 }]
      : [];

  // the empty-result domain: the Chart.js half falls back to its own default
  // scale bounds; keep the library's linear scale valid
  const speedDomain: [number, number] =
    rows.length > 0 && Number.isFinite(min) && Number.isFinite(max)
      ? [min, max]
      : [0, 1];
  // a configured scale instance (not a factory): the library infers a
  // factory's domain from the channel values and would drop the pinned
  // getMinMax bounds
  const speedScale = scaleLinear().domain(speedDomain);
  const errScale = scaleLinear().domain([0, maxErr]);
  // at most 5 error ticks: whole counts from 0 to the max error count,
  // thinned by a whole step until the range fits (the step grows so
  // maxErr/step <= 4, giving <= 5 ticks)
  const errTickStep = Math.max(1, Math.ceil(maxErr / 4));
  // at most 5 wpm ticks: whole-20s candidates from the scale floor to its
  // ceiling, thinned by a multiple-of-20 step until the range fits (the
  // step grows so range/step <= 4, giving <= 5 ticks); skipped for the
  // empty-result bounds
  const wpmTickStep = 20 * Math.max(1, Math.ceil((max - min) / (20 * 4)));
  // the axisTickStubs marks draw the stubs; the padding takes over the
  // stub length so the labels keep their place
  const libraryTickStubsOff = {
    line: false,
    padding: AXIS_TICK_STUB_SIZE + 4,
  } as const;
  const wpmTicks =
    Number.isFinite(min) && Number.isFinite(max) && max >= min
      ? Array.from(
          { length: Math.floor((max - min) / wpmTickStep) + 1 },
          (_, i) => min + i * wpmTickStep,
        )
      : undefined;

  return defineChart({
    marks: [
      // the paint order matches the Chart.js dataset order values, back to
      // front: burst (4) under raw (3) under wpm (2) under the error
      // crosses (1); the annotation lines draw over the datasets
      // the axes' tick stubs first, under every dataset like Chart.js
      // ticks: the library paints its own above the marks, crossing a line
      // along the plot edge (eg. wpm at 0)
      axisTickStubs({ scale: "x", side: "bottom" }),
      axisTickStubs({ scale: "wpm", side: "left" }),
      maxErr > 0 ? axisTickStubs({ scale: "error", side: "right" }) : null,
      // no mark binds the reserved y scale: the named scales own every
      // vertical channel, so the spec's y entry is null
      vis.burst
        ? decorative(
            areaY(rows, {
              id: "burst",
              x: "label",
              y: (it) => it.burst,
              yScale: "wpm",
              fill: burstFill,
              // the Chart.js half clips this dataset's fill at the plot's
              // bottom edge; the fill baseline pins to the scale floor so the
              // area never paints below the x axis when the scale doesn't
              // start at zero (the default baseline, 0, sits under the plot)
              ...(Number.isFinite(min) ? { y1: min } : {}),
              // the Chart.js half fills this dataset to the origin through
              // `Chart.defaults.elements.line.fill`, painting burstFill's own
              // alpha: areaY's default fillOpacity of 0.2 would multiply it
              // down to 10%, invisible over the plot background
              fillOpacity: 1,
              curve: resultSpeedCurve,
            }),
          )
        : null,
      vis.burst
        ? dot(rows, {
            id: "burst-points",
            x: "label",
            y: (it) => it.burst,
            yScale: "wpm",
            fill: theme.sub,
            r: 3,
          })
        : null,
      vis.burst
        ? decorative(
            lineY(rows, {
              id: "burst-line",
              x: "label",
              y: (it) => it.burst,
              yScale: "wpm",
              strokeWidth: 3,
              stroke: theme.sub,
              curve: resultSpeedCurve,
            }),
          )
        : null,
      vis.raw
        ? decorative(
            lineY(rows, {
              id: "raw",
              x: "label",
              y: (it) => it.raw,
              yScale: "wpm",
              stroke: `${theme.main}99`,
              strokeWidth: 2,
              strokeDasharray: "8 8",
              curve: resultSpeedCurve,
            }),
          )
        : null,
      decorative(
        lineY(rows, {
          id: "wpm",
          x: "label",
          y: (it) => it.wpm,
          yScale: "wpm",
          stroke: theme.main,
          strokeWidth: 3,
          curve: resultSpeedCurve,
        }),
      ),
      dot(rows, {
        id: "wpm-points",
        x: "label",
        y: (it) => it.wpm,
        yScale: "wpm",
        fill: theme.main,
        r: 3,
      }),
      vis.errors
        ? decorative(
            errorCross(rows, {
              id: "errors",
              x: "label",
              y: (it) => it.err,
              yScale: "error",
              color: theme.error,
            }),
          )
        : null,
      visiblePbLines.length > 0
        ? ruleY(visiblePbLines, {
            id: "pb-lines",
            y: (it) => it.value,
            yScale: "wpm",
            stroke: `${theme.sub}55`,
            strokeWidth: 1,
          })
        : null,
      labelRows.length > 0
        ? decorative(
            labelBadge(labelRows, {
              id: "pb-labels",
              x: "x",
              y: "y",
              yScale: "wpm",
              text: (it) => it.text,
              anchor: (it) => it.anchor,
              dx: (it) => it.dx,
              // the Chart.js annotation label: a theme.sub pill, theme.bg text.
              // The Chart.js padding is per side of the font box; the badge's
              // padding sits outside the measured ink box, which is smaller
              // than the font box, so the pill needs a little more of it
              fill: theme.bg,
              background: theme.sub,
              paddingX: 10,
              paddingY: 5,
              radius: 3,
              // the Chart.js annotation label size; tanstack-charts.scss keeps
              // the pin off the badge labels so this one paints
              fontSize: 11,
            }),
          )
        : null,
      funboxLabelRows.length > 0
        ? decorative(
            text(funboxLabelRows, {
              id: "funbox-label",
              x: "x",
              y: "y",
              yScale: "wpm",
              text: (it) => it.text,
              anchor: (it) => it.anchor,
              dx: (it) => 10 + it.dx,
              dy: -10,
              fill: theme.sub,
              fontSize: 11,
            }),
          )
        : null,
    ].filter((it) => it !== null),
    scales: {
      x: {
        // the category equivalent: one slot per timer-boundary label, the
        // ticks thin collision-aware like the old autoSkip
        scale: () => scalePoint().domain(labels),
        grid: true,
        // no axis line, like the y scales: the scene paints the axes above
        // the marks
        axis: { line: false, ticks: libraryTickStubsOff },
      },
      y: null,
      wpm: {
        channel: "y",
        side: "left",
        scale: speedScale,
        grid: true,
        axis: {
          label: unit.fullUnitString,
          // the scene paints the axes above the marks: the axis line would
          // bisect the edge error crosses (the 1s/last-second ones sit on
          // the plot bounds), so the y-axis lines stay hidden
          line: false,
          ticks: libraryTickStubsOff,
          ...(wpmTicks === undefined
            ? {}
            : {
                ticks: {
                  ...libraryTickStubsOff,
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
        grid: false,
        // the error scale hides entirely when every error count is zero
        // (the crosses are invisible there anyway)
        axis:
          maxErr > 0
            ? {
                label: "Errors",
                // no axis line: it would bisect the edge error crosses
                line: false,
                // whole counts only, thinned to at most 5 ticks
                ticks: {
                  ...libraryTickStubsOff,
                  values: Array.from(
                    { length: Math.floor(maxErr / errTickStep) + 1 },
                    (_, i) => i * errTickStep,
                  ),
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
        if (point === undefined) return { rows: [] };
        const it = point.datum;
        const rows: ChartTooltipRow[] = [
          {
            label: `${unitName}:`,
            value: String(it.wpm),
            color: theme.main,
          },
        ];
        // the hidden datasets stay out of the tooltip, like the Chart.js
        // index mode; every row carries its series colour swatch, like the
        // Chart.js tooltip's colour boxes
        if (vis.raw) {
          rows.push({
            label: "raw:",
            value: String(it.raw),
            color: `${theme.main}99`,
          });
        }
        if (vis.errors) {
          rows.push({
            label: "errors:",
            value: String(it.err),
            color: theme.error,
          });
        }
        if (vis.burst) {
          rows.push({
            label: "burst:",
            value: String(it.burst),
            color: burstFill,
          });
        }
        return { title: it.label, rows };
      },
    },
  });
}

export const __testing = {
  buildResultChartDefinition,
  getMinMax,
};

export function ResultChart(props: {
  result: CompletedResult;
  eventLog: EventLog;
}): JSXElement {
  // read once per result - saveResult() overwrites the local pb with this result
  const localPbWpm = createMemo(() => {
    const result = props.result;
    return untrack(() => getLocalPbWpm(result));
  });

  // the data preparation both renderer halves share
  const prepared = createMemo(() => {
    const unit = getTypingSpeedUnit(getConfig.typingSpeedUnit);
    const vis = getChartDataVisibility();

    const result = props.result;
    // tag pb lines show up once their tag has loaded
    const tagPbs = resultState.tags.flatMap((tag) => {
      const name = getTag(tag.id)?.name;
      return tag.chartPb !== undefined && name !== undefined
        ? [{ name, pb: tag.chartPb }]
        : [];
    });

    const data = buildChartData(
      result,
      props.eventLog,
      unit,
      getSmoothedBurst(),
      isFakeChartData(),
    );

    const pbLines = buildPbLines(localPbWpm(), unit, tagPbs);
    for (const line of pbLines) {
      line.visible = line.id === "lpb" ? vis.pbLine : vis.tagPbLine;
    }

    const { min, max } = getMinMax(
      data,
      vis,
      pbLines,
      unit,
      getConfig.startGraphsAtZero,
    );

    return { unit, vis, data, pbLines, min, max };
  });

  const tanstackDefinition = createMemo(() => {
    const { vis, data, pbLines, min, max, unit } = prepared();
    return buildResultChartDefinition(data, {
      theme: getTheme(),
      vis,
      pbLines,
      funboxContent: getFunboxLabelContent(props.result),
      min,
      max,
      unitName: getConfig.typingSpeedUnit,
      unit,
    });
  });

  // the word-highlight side effect moved off the tooltip callbacks: the focus
  // group change carries the same x label the tooltip title had
  let prevHighlightLabel: string | undefined;
  const highlightWordsForFocusGroup = (
    points: readonly { xValue: unknown }[],
  ): void => {
    const point = points[0];
    if (point === undefined) return;
    const label = String(point.xValue);
    if (prevHighlightLabel === label) return;
    prevHighlightLabel = label;
    try {
      const keypressIndex = Math.round(parseFloat(label)) - 1;
      const eventLog = getResultData()?.eventLog;
      if (eventLog === undefined) return;
      const unique = [
        ...new Set(getWordIndexesForSecond(eventLog, keypressIndex)),
      ];
      const first = unique[0];
      const last = lastElementFromArray(unique);
      if (first === undefined || last === undefined) return;
      void ResultWordHighlight.highlightWordsInRange(first, last);
    } catch {}
  };

  const chartConfig = createMemo(() => {
    const theme = getTheme();
    const fontFamily = getConfig.fontFamily.replace(/_/g, " ");
    const { vis, data, pbLines, min, max, unit } = prepared();

    const annotations = pbLines.map((line) =>
      pbAnnotation(line, theme, fontFamily),
    );
    const funboxContent = getFunboxLabelContent(props.result);
    const label =
      funboxContent !== undefined
        ? funboxAnnotation(funboxContent, min, theme, fontFamily)
        : undefined;
    const allAnnotations =
      label !== undefined ? [...annotations, label] : annotations;

    return buildChartConfig(data, vis, allAnnotations, min, max, unit, theme);
  });

  return (
    // the bottom padding is the band the legend overlay hangs into: without
    // it the buttons sit on the x-axis line and its tick labels
    <div class={cn("group/chart relative h-54 w-full pb-6")}>
      <div
        class={cn(
          // z-1 lifts the overlay over the chart: the TanStack host is
          // position: relative, so as a later positioned sibling it would
          // otherwise paint over the axis labels beneath it (the Chart.js
          // canvas is static, so the overlay wins there on its own)
          "pointer-events-none absolute right-0 bottom-0 z-1 flex rounded bg-bg p-[0.25em] text-em-xs transition-opacity",
          "opacity-0 group-hover/chart:pointer-events-auto group-hover/chart:opacity-100",
        )}
      >
        <Button
          type="button"
          variant="text"
          class="px-3 [--legend-color:var(--color-sub)] hover:bg-sub-alt"
          tabIndex="-1"
          onClick={() =>
            setConfig("startGraphsAtZero", !getConfig.startGraphsAtZero)
          }
          text="scale"
          fa={{
            icon: "fa-chart-line",
            class: "text-sub",
          }}
        />

        <For each={legend}>
          {(item) => {
            const active = (): boolean => getChartDataVisibility()[item.id];
            return (
              <Button
                variant="text"
                class={cn("px-3 hover:bg-sub-alt", item.legendColor, {
                  hidden: item.visible !== undefined && !item.visible(),
                })}
                tabIndex="-1"
                onClick={() =>
                  setChartDataVisibility((vis) => ({
                    ...vis,
                    [item.id]: !vis[item.id],
                  }))
                }
              >
                <Show when={item.icon}>
                  {(icon) => (
                    <Fa icon={icon()} class="leading-0 text-(--legend-color)" />
                  )}
                </Show>
                <Show when={!item.icon}>
                  <div
                    class={cn(
                      "duration-half pointer-events-none h-[0.25em] w-[1.5em] rounded-half transition-[background]",
                      item.line === "dashed"
                        ? "bg-[linear-gradient(90deg,var(--legend-color)_40%,transparent_40%_60%,var(--legend-color)_60%)]"
                        : "bg-(--legend-color)",
                    )}
                  ></div>
                </Show>
                <div
                  class={cn(
                    "pointer-events-none",
                    !active() ? "line-through" : "",
                  )}
                >
                  {item.text}
                </div>
              </Button>
            );
          }}
        </For>
      </div>
      <div
        class="h-full"
        onMouseEnter={() => ResultWordHighlight.setIsHoverChart(true)}
        onMouseLeave={() => {
          ResultWordHighlight.setIsHoverChart(false);
          ResultWordHighlight.clear();
        }}
      >
        <Show
          when={getUseTanstackCharts()}
          fallback={
            // Stepping stone: replaced by the TanStack implementation; removed in S12
            <ChartJs
              class="h-full"
              name="Result"
              type="line"
              data={chartConfig().data}
              options={chartConfig().options}
            />
          }
        >
          <Chart
            definition={tanstackDefinition()}
            ariaLabel="Typing speed, raw speed, burst and errors per second"
            // responsive per the TanStack guide: no width (the host follows
            // the container; initialWidth seeds the first frame) and a fixed
            // height, like the h-50 wrapper
            height={200}
            initialWidth={640}
            onFocusGroupChange={highlightWordsForFocusGroup}
          />
        </Show>
      </div>
    </div>
  );
}
