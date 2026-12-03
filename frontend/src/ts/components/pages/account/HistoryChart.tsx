import { AccountChart, TypingSpeedUnit } from "@monkeytype/schemas/configs";
import { Mode } from "@monkeytype/schemas/shared";
import {
  type ChartCurve,
  type ChartPoint,
  type SceneArea,
  type SceneGroup,
  createMark,
  defineChart,
  dot,
  lineY,
} from "@tanstack/charts";
import { d3Curve } from "@tanstack/charts/d3/shape";
import { decorative } from "@tanstack/charts/mark/decorative";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { Chart } from "@tanstack/charts/solid";
import { tooltip } from "@tanstack/charts/tooltip";
import { curveCardinal } from "d3-shape";
import { format as dateFormat } from "date-fns/format";
import { createDeferred, createMemo, JSXElement, Show } from "solid-js";

import type { NormalizedLocalResult } from "../../../collections/results";

import { setConfig } from "../../../config/setters";
import { getConfig } from "../../../config/store";
import { Theme } from "../../../constants/themes";
import { getUseTanstackCharts } from "../../../dev/chart-parity";
import { getTheme } from "../../../theme/state";
import { blendTwoHexColors } from "../../../utils/colors";
import {
  formatAccuracy,
  formatDecimals,
  formatTypingSpeed,
} from "../../../utils/format";
import { findLineByLeastSquares } from "../../../utils/numbers";
import { TypingSpeedUnitSettings } from "../../../utils/typing-speed-units";
import { Button } from "../../common/Button";
import { ChartJs } from "../../common/ChartJs";

export type HistoryChartClickEvent = {
  index: number;
  _id: string;
};

/** One prepared row of the account history chart (one per result, index 0 = latest). */
export type HistoryChartRow = {
  /** Position on the reversed x scale: the result's index. */
  x: number;
  /** The result's id: stable scene identity across data updates. */
  key: string;
  /** Typing speed in the display unit. */
  wpm: number;
  /** Raw speed in the display unit (tooltip). */
  rawWpm: number;
  /** Accuracy, percent. */
  acc: number;
  /** Best speed from this result to the oldest: the PB step line. */
  pb: number;
  wpmAvg10: number;
  accAvg10: number;
  wpmAvg100: number;
  accAvg100: number;
  /** The source result: the tooltip content. */
  result: NormalizedLocalResult<Mode>;
};

/** Everything the TanStack definition captures besides the rows. */
export type HistoryChartSettings = {
  theme: Theme;
  beginAtZero: boolean;
  typingSpeedUnit: TypingSpeedUnitSettings;
  /** The unit key ("wpm", "cpm", …): the tooltip's first line. */
  speedUnit: TypingSpeedUnit;
  accountChart: Readonly<AccountChart>;
};

const WPM_MARK_ID = "wpm";
const ACC_MARK_ID = "acc";

/**
 * Chart.js's global `tension: 0.5` (the wrapper sets it on every line chart):
 * a cardinal curve with the same tension on the average lines. The PB line
 * uses its own step curve instead.
 */
const cardinalTensionHalfCurve = d3Curve(curveCardinal.tension(0.5));

/**
 * Chart.js's `stepped: true` (step-after): horizontal to the next x, then
 * vertical. Only the line() path is used: the PB mark never fills.
 */
const stepAfterCurve: ChartCurve = {
  line(points) {
    const first = points[0];
    if (first === undefined) return "";
    let d = `M ${first[0]} ${first[1]}`;
    for (let i = 1; i < points.length; i++) {
      const current = points[i];
      const previous = points[i - 1];
      if (current === undefined || previous === undefined) continue;
      d += ` L ${current[0]} ${previous[1]} L ${current[0]} ${current[1]}`;
    }
    return d;
  },
  area: () => "",
};

/**
 * The filled triangle accuracy markers: the Chart.js acc dataset's
 * `pointStyle: "triangle"` at its 3.5 radius. The built-in `dot` only paints
 * circles, so the triangles are a `createMark` of one scene area per row
 * (the hexagon mark's geometry), with one interaction point per row.
 */
function accTriangles(rows: readonly HistoryChartRow[], color: string) {
  return createMark<HistoryChartRow, number, number, "x", "acc">(() => ({
    id: ACC_MARK_ID,
    channels: {
      x: { scale: "x", values: rows.map((it) => it.x) },
      y: { scale: "acc", values: rows.map((it) => it.acc) },
    },
    render({ scales }) {
      const xScale = scales["x"];
      const yScale = scales["acc"];
      if (xScale === undefined || yScale === undefined) return { nodes: [] };

      const areas: SceneArea[] = [];
      const points: ChartPoint<HistoryChartRow, number, number>[] = [];

      rows.forEach((row, index) => {
        const x = xScale.map(row.x);
        const y = yScale.map(row.acc);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;

        const key = `${ACC_MARK_ID}:${row.key}`;
        const point: ChartPoint<HistoryChartRow, number, number> = {
          key,
          markId: ACC_MARK_ID,
          group: null,
          groupLabel: ACC_MARK_ID,
          datum: row,
          datumIndex: index,
          xValue: row.x,
          yValue: row.acc,
          x,
          y,
          color,
        };
        points.push(point);
        // the Chart.js "triangle" vertices: 0/120/240° clockwise from the top
        const r = 3.5;
        areas.push({
          kind: "area",
          key,
          points: [
            [x, y - r],
            [
              x + Math.sin((2 * Math.PI) / 3) * r,
              y - Math.cos((2 * Math.PI) / 3) * r,
            ],
            [
              x + Math.sin((4 * Math.PI) / 3) * r,
              y - Math.cos((4 * Math.PI) / 3) * r,
            ],
          ],
          interaction: { point },
          style: { fill: color },
        });
      });

      return {
        nodes: [
          {
            kind: "group",
            key: ACC_MARK_ID,
            className: "ts-chart__acc-triangles",
            ariaHidden: true,
            children: areas,
          } satisfies SceneGroup,
        ],
        points,
      };
    },
  }));
}

/** The average of the `windowSize` results at and after each index, clipped at the oldest. */
function movingAverage(data: number[], windowSize: number): number[] {
  return data.map((_, i, array) => {
    const subset = array.slice(i, i + windowSize);

    if (subset.length === 0) return 0;

    const sum = subset.reduce((acc, value) => acc + value, 0);

    return sum / subset.length;
  });
}

/** The best value from each index to the oldest: the PB step line data. */
function pb(data: number[]): number[] {
  const result = new Array<number>(data.length);
  let currentMax: number = -Infinity;

  for (let i = data.length - 1; i >= 0; i--) {
    const value = Number(data[i]);

    if (Number.isFinite(value)) {
      currentMax = Math.max(currentMax, value);
    }

    result[i] = currentMax;
  }

  return result;
}

/*
 * The tick and domain math of the history chart's linear scales, ported from
 * Chart.js 3.7's numeric scale (`niceNum` + the stepSize path of
 * `generateTicks` with bounds: "ticks", no count or precision): the same
 * ticks the Chart.js half draws, so the two renderers stay pixel-aligned on
 * the axes while both coexist.
 */

function niceNum(range: number): number {
  const roundedRange = Math.round(range);
  range = almostEquals(range, roundedRange, range / 1000)
    ? roundedRange
    : range;
  const niceRange = 10 ** Math.floor(Math.log10(range));
  const fraction = range / niceRange;
  const niceFraction =
    fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return niceFraction * niceRange;
}

function almostEquals(x: number, y: number, epsilon: number): boolean {
  return Math.abs(x - y) < epsilon;
}

function almostWhole(x: number, epsilon: number): boolean {
  const rounded = Math.round(x);
  return rounded - epsilon <= x && rounded + epsilon >= x;
}

function decimalPlacesOf(x: number): number {
  if (!Number.isFinite(x)) return 0;
  let e = 1;
  let p = 0;
  while (Math.round(x * e) / e !== x) {
    e *= 10;
    p++;
  }
  return p;
}

// Chart.js's _maxDigits for the history chart's fixed 400 px scale with the
// default 12 px tick font (line height 1.2); it only feeds the duplicate-tick
// tolerance below.
const TICK_MAX_DIGITS = 400 / 14.4;

// Chart.js's relativeLabelSize with this chart's fixed tick options
// (vertical axis, no rotation).
function relativeLabelSize(value: number, minSpacing: number): number {
  const length = 0.75 * minSpacing * String(value).length;
  return Math.min(minSpacing / 1, length);
}

/**
 * The linear scale of the wpm and acc axes, ported from Chart.js's numeric
 * scale: `determineDataLimits` + `handleTickRangeOptions` for the final
 * bounds (the user min/max replace the data limits, and beginAtZero's
 * setMin/setMax only apply while a user bound is undefined - so the acc
 * scale's 0/100 bounds are never shifted toward zero), then `generateTicks`
 * over those final bounds with the `stepSize` maxTicks of `getTickLimit`.
 * Same ticks and domain the Chart.js half draws, so the renderers stay
 * axis-aligned while both coexist.
 */
export function historyLinearScale(options: {
  dataMin: number;
  dataMax: number;
  step: number;
  beginAtZero?: boolean;
  min?: number;
  max?: number;
}): { min: number; max: number; ticks: number[] } {
  const { step, beginAtZero = false, min: userMin, max: userMax } = options;
  const minDefined = userMin !== undefined;
  const maxDefined = userMax !== undefined;

  // determineDataLimits: without data the limits fall back to [0, 1]; the
  // user bounds replace the data limits when defined
  const dataMin = Number.isFinite(options.dataMin) ? options.dataMin : 0;
  const dataMax = Number.isFinite(options.dataMax) ? options.dataMax : 1;
  let min = minDefined ? userMin : dataMin;
  let max = maxDefined ? userMax : dataMax;
  [min, max] = [Math.min(min, max), Math.max(min, max)];

  // handleTickRangeOptions: the beginAtZero shifts only take effect while
  // the corresponding user bound is undefined
  const setMin = (value: number): void => {
    if (!minDefined) min = value;
  };
  const setMax = (value: number): void => {
    if (!maxDefined) max = value;
  };
  if (beginAtZero) {
    const minSign = Math.sign(min);
    const maxSign = Math.sign(max);
    if (minSign < 0 && maxSign < 0) setMax(0);
    else if (minSign > 0 && maxSign > 0) setMin(0);
  }
  if (min === max) {
    const offset =
      max >= Number.MAX_SAFE_INTEGER || min <= Number.MIN_SAFE_INTEGER
        ? Math.abs(max * 0.05)
        : 1;
    setMax(max + offset);
    if (!beginAtZero) setMin(min - offset);
  }
  if (min === max) {
    // both user bounds defined and equal: Chart.js's generateTicks breaks
    // there (spacing 0); keep the TanStack scale valid
    max += 1;
  }

  // generateTicks over the final scale bounds (Chart.js passes this._range)
  const rmin = min;
  const rmax = max;
  // getTickLimit's stepSize path, on the same final bounds
  const maxTicks = Math.min(
    Math.ceil(rmax / step) - Math.floor(rmin / step) + 1,
    1000,
  );
  const maxSpaces = maxTicks - 1;
  let spacing = niceNum((rmax - rmin) / maxSpaces / step) * step;
  if (spacing < 1e-14 && !minDefined && !maxDefined) {
    return { min: rmin, max: rmax, ticks: [rmin, rmax] };
  }
  let numSpaces = Math.ceil(rmax / spacing) - Math.floor(rmin / spacing);
  if (numSpaces > maxSpaces) {
    spacing = niceNum((numSpaces * spacing) / maxSpaces / step) * step;
  }
  // bounds: "ticks"
  let niceMin = Math.floor(rmin / spacing) * spacing;
  let niceMax = Math.ceil(rmax / spacing) * spacing;
  if (
    minDefined &&
    maxDefined &&
    almostWhole((userMax - userMin) / step, spacing / 1000)
  ) {
    numSpaces = Math.round(Math.min((userMax - userMin) / spacing, maxTicks));
    spacing = (userMax - userMin) / numSpaces;
    niceMin = userMin;
    niceMax = userMax;
  } else {
    numSpaces = (niceMax - niceMin) / spacing;
    if (almostEquals(numSpaces, Math.round(numSpaces), spacing / 1000)) {
      numSpaces = Math.round(numSpaces);
    } else {
      numSpaces = Math.ceil(numSpaces);
    }
  }
  const factor =
    10 ** Math.max(decimalPlacesOf(spacing), decimalPlacesOf(niceMin));
  niceMin = Math.round(niceMin * factor) / factor;
  niceMax = Math.round(niceMax * factor) / factor;

  const minSpacing = (rmax - rmin) / (TICK_MAX_DIGITS + 1);
  const ticks: number[] = [];
  let j = 0;
  if (minDefined) {
    if (niceMin !== userMin) {
      ticks.push(userMin);
      if (niceMin < userMin) j++;
      if (
        almostEquals(
          Math.round((niceMin + j * spacing) * factor) / factor,
          userMin,
          relativeLabelSize(userMin, minSpacing),
        )
      ) {
        j++;
      }
    } else if (niceMin < userMin) {
      j++;
    }
  }
  for (; j < numSpaces; j++) {
    ticks.push(Math.round((niceMin + j * spacing) * factor) / factor);
  }
  if (maxDefined && niceMax !== userMax) {
    const last = ticks[ticks.length - 1];
    if (
      last !== undefined &&
      almostEquals(last, userMax, relativeLabelSize(userMax, minSpacing))
    ) {
      ticks[ticks.length - 1] = userMax;
    } else {
      ticks.push(userMax);
    }
  } else if (!maxDefined || niceMax === userMax) {
    ticks.push(niceMax);
  }

  return {
    min: Math.min(...ticks),
    max: Math.max(...ticks),
    ticks: [...ticks].sort((a, b) => a - b),
  };
}

/**
 * The big result tooltip (the Chart.js beforeLabel of the speed dataset):
 * speed, raw, accuracy, mode, difficulty, punctuation, language, PB, date.
 */
function speedTooltip(
  row: HistoryChartRow,
  speedUnit: TypingSpeedUnit,
): string {
  const result = row.result;
  let label =
    `${speedUnit}: ${formatDecimals(row.wpm, { showDecimalPlaces: true })}` +
    "\n" +
    `raw: ${formatDecimals(row.rawWpm, { showDecimalPlaces: true })}` +
    "\n" +
    `acc: ${formatAccuracy(row.acc, { showDecimalPlaces: true })}` +
    "\n\n" +
    `mode: ${result.mode} `;

  if (result.mode === "time") {
    label += result.mode2;
  } else if (result.mode === "words") {
    label += result.mode2;
  }

  const difficulty = result.difficulty ?? "normal";
  label += `\ndifficulty: ${difficulty}`;

  label +=
    "\n" +
    `punctuation: ${result.punctuation}` +
    "\n" +
    `language: ${result.language}` +
    `${result.isPb ? "\n\nnew personal best" : ""}` +
    "\n\n" +
    `date: ${dateFormat(new Date(result.timestamp), "dd MMM yyyy HH:mm")}`;

  return label;
}

/** The accuracy tooltip (the Chart.js beforeLabel of the acc dataset). */
function accTooltip(row: HistoryChartRow): string {
  return (
    `error rate: ${formatAccuracy(100 - row.acc, { showDecimalPlaces: true })}` +
    "\n" +
    `acc: ${formatAccuracy(row.acc, { showDecimalPlaces: true })}`
  );
}

/**
 * The TanStack definition of the account history chart: the speed dots and
 * the average lines over a reversed linear x, a right wpm scale and a
 * reversed left accuracy scale; the accuracy markers are filled triangles
 * (the Chart.js pointStyle) and the PB line a step line. The PB and average
 * lines are decorative (non-interactive), like the Chart.js tooltip filter
 * that keeps them out of the hover. Pure: asserted in
 * __tests__/components/pages/account/HistoryChart.spec.tsx.
 */
export function buildHistoryChartDefinition(
  rows: HistoryChartRow[],
  {
    theme,
    beginAtZero,
    typingSpeedUnit,
    speedUnit,
    accountChart,
  }: HistoryChartSettings,
) {
  const isSpeed = accountChart[0] === "on";
  const isAcc = accountChart[1] === "on";
  const isAvg10 = accountChart[2] === "on";
  const isAvg100 = accountChart[3] === "on";

  // the blended shades: [main, 40% blended, 20% blended]; the more average
  // lines shown, the lighter the base series, each average line one shade
  // darker than the base, avg-100 always the main colour
  const wpmShaded = blendTwoHexColors(theme.bg, theme.main, 0.4);
  const wpmFaded = blendTwoHexColors(theme.bg, theme.main, 0.2);
  const wpmDotColor =
    isAvg10 && isAvg100
      ? wpmFaded
      : isAvg10 || isAvg100
        ? wpmShaded
        : theme.main;
  const wpmAvg10Color = isAvg100 ? wpmShaded : theme.main;
  const accShaded = blendTwoHexColors(theme.bg, theme.sub, 0.4);
  const accFaded = blendTwoHexColors(theme.bg, theme.sub, 0.2);
  const accDotColor =
    isAvg10 && isAvg100
      ? accFaded
      : isAvg10 || isAvg100
        ? accShaded
        : theme.sub;
  const accAvg10Color = isAvg100 ? accShaded : theme.sub;
  const pbColor = blendTwoHexColors(theme.bg, theme.text, 0.2);

  const wpmValues = isSpeed ? rows.map((it) => it.wpm) : [];
  const fullAccValues = rows.map((it) => it.acc);
  const visibleAccValues = isAcc ? fullAccValues : [];
  const wpmScale = historyLinearScale({
    dataMin: wpmValues.length > 0 ? Math.min(...wpmValues) : NaN,
    dataMax: wpmValues.length > 0 ? Math.max(...wpmValues) : NaN,
    step: typingSpeedUnit.historyStepSize,
    beginAtZero,
  });
  // like the Chart.js options: 0 while the speed series shows (the accuracy
  // line hugs the bottom), else zoomed to the lowest accuracy in steps of 5
  const accMin =
    isSpeed || fullAccValues.length === 0
      ? 0
      : Math.floor(Math.min(...fullAccValues) / 5) * 5;
  const accScale = historyLinearScale({
    dataMin: visibleAccValues.length > 0 ? Math.min(...visibleAccValues) : NaN,
    dataMax: visibleAccValues.length > 0 ? Math.max(...visibleAccValues) : NaN,
    step: 10,
    min: accMin,
    max: 100,
  });

  // paint order is the Chart.js dataset order (order, then index): the
  // average-100 lines, the average-10 lines, the base series, PB line on top
  const wpmAvg100Mark =
    isSpeed && isAvg100
      ? decorative(
          lineY(rows, {
            id: "wpmAvg100",
            x: "x",
            y: "wpmAvg100",
            yScale: "wpm",
            key: "key",
            stroke: theme.main,
            strokeWidth: 3,
            curve: cardinalTensionHalfCurve,
          }),
        )
      : null;
  const accAvg100Mark =
    isAcc && isAvg100
      ? decorative(
          lineY(rows, {
            id: "accAvg100",
            x: "x",
            y: "accAvg100",
            yScale: "acc",
            key: "key",
            stroke: theme.sub,
            strokeWidth: 3,
            curve: cardinalTensionHalfCurve,
          }),
        )
      : null;
  const wpmAvg10Mark =
    isSpeed && isAvg10
      ? decorative(
          lineY(rows, {
            id: "wpmAvg10",
            x: "x",
            y: "wpmAvg10",
            yScale: "wpm",
            key: "key",
            stroke: wpmAvg10Color,
            strokeWidth: 3,
            curve: cardinalTensionHalfCurve,
          }),
        )
      : null;
  const accAvg10Mark =
    isAcc && isAvg10
      ? decorative(
          lineY(rows, {
            id: "accAvg10",
            x: "x",
            y: "accAvg10",
            yScale: "acc",
            key: "key",
            stroke: accAvg10Color,
            strokeWidth: 3,
            curve: cardinalTensionHalfCurve,
          }),
        )
      : null;
  const wpmMark = isSpeed
    ? dot(rows, {
        id: WPM_MARK_ID,
        x: "x",
        y: "wpm",
        yScale: "wpm",
        key: "key",
        r: 3,
        fill: wpmDotColor,
      })
    : null;
  const accMark = isAcc ? accTriangles(rows, accDotColor) : null;
  const pbMark = isSpeed
    ? decorative(
        lineY(rows, {
          id: "pb",
          x: "x",
          y: "pb",
          yScale: "wpm",
          key: "key",
          stroke: pbColor,
          strokeWidth: 3,
          curve: stepAfterCurve,
        }),
      )
    : null;

  const marks = [
    wpmAvg100Mark,
    accAvg100Mark,
    wpmAvg10Mark,
    accAvg10Mark,
    wpmMark,
    accMark,
    pbMark,
  ].filter((it) => it !== null);

  return defineChart({
    marks,
    scales: {
      // no mark binds the reserved y scale: the named scales own both
      // vertical channels
      y: null,
      x: {
        // reversed like the Chart.js scale: the latest result on the right,
        // one unit of padding at each end
        scale: scaleLinear().domain([-1, rows.length]),
        reverse: true,
        axis: false,
      },
      wpm: {
        channel: "y",
        side: "right",
        scale: scaleLinear().domain([wpmScale.min, wpmScale.max]),
        grid: true,
        axis: {
          label: typingSpeedUnit.fullUnitString,
          ticks: { values: wpmScale.ticks },
        },
      },
      acc: {
        channel: "y",
        side: "left",
        scale: scaleLinear().domain([accScale.min, accScale.max]),
        reverse: true,
        axis: {
          label: "Accuracy",
          ticks: { values: accScale.ticks },
        },
      },
    },
    tooltip: {
      use: tooltip,
      format: (point) =>
        point.markId === WPM_MARK_ID
          ? speedTooltip(point.datum, speedUnit)
          : accTooltip(point.datum),
    },
    focus: "nearest",
    // the Chart.js hover mode is nearest without intersect and with no
    // distance cap: the tooltip follows the nearest series point
    maxFocusDistance: Number.POSITIVE_INFINITY,
  });
}

export function HistoryChart(props: {
  results: NormalizedLocalResult<Mode>[];
  beginAtZero: boolean;
  typingSpeedUnit: TypingSpeedUnitSettings;
  onClick?: (event: HistoryChartClickEvent) => void;
}): JSXElement {
  const formatAcc = (accuracy: number): string =>
    formatAccuracy(accuracy, { showDecimalPlaces: true });
  const formatSpeed = (wpm: number): string =>
    formatTypingSpeed(wpm, { showDecimalPlaces: true });

  const rows = createMemo<HistoryChartRow[]>(() => {
    const wpmValues = props.results.map((it) =>
      props.typingSpeedUnit.fromWpm(it.wpm),
    );
    const accValues = props.results.map((it) => it.acc);
    const pbValues = pb(wpmValues);
    const wpmAvg10 = movingAverage(wpmValues, 10);
    const accAvg10 = movingAverage(accValues, 10);
    const wpmAvg100 = movingAverage(wpmValues, 100);
    const accAvg100 = movingAverage(accValues, 100);

    return props.results.map((it, i) => ({
      x: i,
      key: it._id,
      wpm: wpmValues[i] ?? 0,
      rawWpm: props.typingSpeedUnit.fromWpm(it.rawWpm),
      acc: accValues[i] ?? 0,
      pb: pbValues[i] ?? 0,
      wpmAvg10: wpmAvg10[i] ?? 0,
      accAvg10: accAvg10[i] ?? 0,
      wpmAvg100: wpmAvg100[i] ?? 0,
      accAvg100: accAvg100[i] ?? 0,
      result: it,
    }));
  });

  const definition = createMemo(() =>
    buildHistoryChartDefinition(rows(), {
      theme: getTheme(),
      beginAtZero: props.beginAtZero,
      typingSpeedUnit: props.typingSpeedUnit,
      speedUnit: getConfig.typingSpeedUnit,
      accountChart: getConfig.accountChart,
    }),
  );

  // The Chart.js half waits up to 500 ms of idle before redrawing this dense
  // chart; the TanStack half keeps the equivalent gate on its definition
  // until S11 measures whether it is still needed.
  const deferredDefinition = createDeferred(definition, { timeoutMs: 500 });

  const colorIndex = (...val: boolean[]): number =>
    val.filter((it) => it).length;

  const datasetOptions = createMemo(() => {
    const wpmColors = [
      getTheme().main,
      blendTwoHexColors(getTheme().bg, getTheme().main, 0.4),
      blendTwoHexColors(getTheme().bg, getTheme().main, 0.2),
    ];
    const accColors = [
      getTheme().sub,
      blendTwoHexColors(getTheme().bg, getTheme().sub, 0.4),
      blendTwoHexColors(getTheme().bg, getTheme().sub, 0.2),
    ];

    const isSpeed = getConfig.accountChart[0] === "on";
    const isAcc = getConfig.accountChart[1] === "on";
    const isAvg10 = getConfig.accountChart[2] === "on";
    const isAvg100 = getConfig.accountChart[3] === "on";

    return {
      wpm: {
        yAxisID: "wpm",
        fill: false,
        borderWidth: 0,
        hidden: !isSpeed,
        pointBackgroundColor: wpmColors[colorIndex(isAvg10, isAvg100)],
        order: 3,
      },
      wpmAvg10: {
        yAxisID: "wpm",
        fill: false,
        pointRadius: 0,
        pointHoverRadius: 0,
        hidden: !isSpeed || !isAvg10,
        borderColor: wpmColors[colorIndex(isAvg10, isAvg100) - 1],
        order: 2,
      },
      wpmAvg100: {
        yAxisID: "wpm",
        fill: false,
        pointRadius: 0,
        pointHoverRadius: 0,
        hidden: !isSpeed || !isAvg100,
        borderColor: wpmColors[0],
        order: 1,
      },
      acc: {
        yAxisID: "acc",
        fill: false,
        pointStyle: "triangle",
        borderWidth: 0,
        pointRadius: 3.5,
        hidden: !isAcc,
        pointBackgroundColor: accColors[colorIndex(isAvg10, isAvg100)],
        order: 3,
      },
      accAvg10: {
        yAxisID: "acc",
        fill: false,
        pointRadius: 0,
        pointHoverRadius: 0,
        hidden: !isAcc || !isAvg10,
        borderColor: accColors[colorIndex(isAvg10, isAvg100) - 1],
        order: 2,
      },
      accAvg100: {
        yAxisID: "acc",
        fill: false,
        pointRadius: 0,
        pointHoverRadius: 0,
        hidden: !isAcc || !isAvg100,
        borderColor: accColors[0],
        order: 1,
      },
      pb: {
        yAxisID: "wpm",
        fill: false,
        stepped: true,
        pointRadius: 0,
        pointHoverRadius: 0,
        order: 4,
        hidden: !isSpeed,
        borderColor: blendTwoHexColors(getTheme().bg, getTheme().text, 0.2),
      },
    };
  });

  const toggleAccountChart = (pos: number): (() => void) => {
    return () => {
      const newValue = [...getConfig.accountChart] as AccountChart;
      newValue[pos] = newValue[pos] === "on" ? "off" : "on";
      setConfig("accountChart", newValue);
    };
  };

  return (
    <>
      <div style={{ height: "400px" }}>
        <Show
          when={getUseTanstackCharts()}
          fallback={
            // Stepping stone: replaced by the TanStack implementation; removed in S12
            <ChartJs
              name="History"
              type="line"
              deferUpdates
              data={{
                labels: props.results.map((_, i) => i),
                datasets: [
                  {
                    data: rows().map((it) => it.wpm),
                    ...datasetOptions().wpm,
                  },
                  {
                    data: rows().map((it) => it.pb),
                    ...datasetOptions().pb,
                  },
                  {
                    data: rows().map((it) => it.acc),
                    ...datasetOptions().acc,
                  },
                  {
                    data: rows().map((it) => it.wpmAvg10),
                    ...datasetOptions().wpmAvg10,
                  },
                  {
                    data: rows().map((it) => it.accAvg10),
                    ...datasetOptions().accAvg10,
                  },
                  {
                    data: rows().map((it) => it.wpmAvg100),
                    ...datasetOptions().wpmAvg100,
                  },
                  {
                    data: rows().map((it) => it.accAvg100),
                    ...datasetOptions().accAvg100,
                  },
                ],
              }}
              options={{
                // responsive: true,
                maintainAspectRatio: false,
                hover: {
                  mode: "nearest",
                  intersect: false,
                },
                onClick: (_, elements) => {
                  const nearest = elements.find((it) => it.datasetIndex === 0);
                  if (nearest === undefined) return;
                  props.onClick?.({
                    index: nearest.index,
                    _id: props.results[nearest.index]?._id as string,
                  });
                },
                scales: {
                  x: {
                    axis: "x",
                    type: "linear",
                    reverse: true,
                    min: -1,
                    max: rows().length,
                    display: false,
                    grid: {
                      display: false,
                    },
                  },
                  wpm: {
                    axis: "y",
                    type: "linear",
                    beginAtZero: props.beginAtZero,
                    ticks: {
                      stepSize: props.typingSpeedUnit.historyStepSize,
                    },
                    display: true,
                    title: {
                      display: true,
                      text: props.typingSpeedUnit.fullUnitString,
                    },
                    position: "right",
                  },
                  acc: {
                    axis: "y",
                    beginAtZero: props.beginAtZero,
                    min:
                      getConfig.accountChart[0] === "on" || rows().length === 0
                        ? 0
                        : Math.floor(
                            Math.min(...rows().map((it) => it.acc)) / 5,
                          ) * 5,
                    max: 100,
                    reverse: true,
                    ticks: {
                      stepSize: 10,
                    },
                    display: true,
                    title: {
                      display: true,
                      text: "Accuracy",
                    },
                    grid: {
                      display: false,
                    },
                    position: "left",
                  },
                },

                plugins: {
                  annotation: {
                    annotations: [],
                  },
                  tooltip: {
                    animation: { duration: 250 },
                    // Disable the on-canvas tooltip
                    enabled: true,

                    intersect: false,
                    external: function (ctx): void {
                      if (ctx === undefined) return;
                      ctx.tooltip.options.displayColors = false;
                    },
                    filter: function (tooltipItem): boolean {
                      return (
                        tooltipItem.datasetIndex !== 1 &&
                        tooltipItem.datasetIndex !== 3 &&
                        tooltipItem.datasetIndex !== 4 &&
                        tooltipItem.datasetIndex !== 5 &&
                        tooltipItem.datasetIndex !== 6
                      );
                    },
                    callbacks: {
                      title: function (): string {
                        return "";
                      },

                      beforeLabel: function (tooltipItem): string {
                        const result = props.results[tooltipItem.dataIndex];
                        if (result === undefined) return "unknown";

                        if (tooltipItem.datasetIndex !== 0) {
                          return `error rate: ${formatAcc(100 - result.acc)}\nacc: ${formatAcc(result.acc)}`;
                        }

                        let label =
                          `${getConfig.typingSpeedUnit}: ${formatSpeed(result.wpm)}` +
                          "\n" +
                          `raw: ${formatSpeed(result.rawWpm)}` +
                          "\n" +
                          `acc: ${formatAcc(result.acc)}` +
                          "\n\n" +
                          `mode: ${result.mode} `;

                        if (result.mode === "time") {
                          label += result.mode2;
                        } else if (result.mode === "words") {
                          label += result.mode2;
                        }

                        let diff = result.difficulty ?? "normal";
                        label += `\ndifficulty: ${diff}`;

                        label +=
                          "\n" +
                          `punctuation: ${result.punctuation}` +
                          "\n" +
                          `language: ${result.language}` +
                          `${result.isPb ? "\n\nnew personal best" : ""}` +
                          "\n\n" +
                          `date: ${dateFormat(
                            new Date(result.timestamp),
                            "dd MMM yyyy HH:mm",
                          )}`;

                        return label;
                      },

                      label: function (): string {
                        return "";
                      },
                      afterLabel: function (_tooltip): string {
                        //accountHistoryActiveIndex = tooltip.dataIndex;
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
            definition={deferredDefinition()}
            ariaLabel="Your typing speed and accuracy history"
            // responsive per the TanStack guide: no width (the host follows
            // the container; initialWidth seeds the first frame) and a fixed
            // height, like the 400 px wrapper and the canvas it replaces
            height={400}
            initialWidth={640}
            onSelect={(point) => {
              // like the Chart.js half: only the speed series opens a result
              if (point?.markId !== WPM_MARK_ID) return;
              props.onClick?.({
                index: point.datum.x,
                _id: point.datum.result._id,
              });
            }}
          />
        </Show>
      </div>
      <div class="grid grid-cols-1 items-center lg:grid-cols-[1fr_30rem]">
        <Trend results={props.results} />
        <div class="grid grid-cols-4 gap-2 text-em-xs max-[475px]:grid-cols-2">
          <Button
            fa={{ icon: "fa-tachometer-alt", fixedWidth: true }}
            text="Speed"
            onClick={toggleAccountChart(0)}
            active={getConfig.accountChart[0] === "on"}
          />
          <Button
            fa={{ icon: "fa-bullseye", fixedWidth: true }}
            text="Accuracy"
            onClick={toggleAccountChart(1)}
            active={getConfig.accountChart[1] === "on"}
          />
          <Button
            fa={{ icon: "fa-chart-line", fixedWidth: true }}
            text="Avg of 10"
            onClick={toggleAccountChart(2)}
            active={getConfig.accountChart[2] === "on"}
          />
          <Button
            fa={{ icon: "fa-chart-line", fixedWidth: true }}
            text="Avg of 100"
            onClick={toggleAccountChart(3)}
            active={getConfig.accountChart[3] === "on"}
          />
        </div>
      </div>
    </>
  );
}

function Trend(props: { results: NormalizedLocalResult<Mode>[] }): JSXElement {
  const trend = createMemo(() => {
    const line = findLineByLeastSquares(
      props.results.map((it) => it.wpm).reverse(),
    );
    if (line === null) return undefined;

    const totalSecondsFiltered = props.results
      .map((it) => it.timeTyping)
      .reduce((acc, it) => acc + it, 0);

    const wpmChange = line[1][1] - line[0][1];
    const wpmChangePerHour = wpmChange * (3600 / totalSecondsFiltered);
    const plus = wpmChangePerHour > 0 ? "+" : "";

    return `Speed change per hour spent typing: ${plus}${formatTypingSpeed(wpmChangePerHour, { showDecimalPlaces: true })} ${getConfig.typingSpeedUnit}`;
  });

  return (
    <Show when={trend() !== undefined}>
      <div class="w-full p-4 text-center text-sub">{trend()}</div>
    </Show>
  );
}
