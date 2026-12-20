import { Mode } from "@monkeytype/schemas/shared";
import { render } from "@solidjs/testing-library";
import { type ChartPoint, type SceneNode } from "@tanstack/charts";
import { createChartScene } from "@tanstack/charts/scene";
import { format as dateFormat } from "date-fns/format";
import { afterEach, describe, expect, it, vi } from "vitest";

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
// no canvas in jsdom - the chart halves render test markers
vi.mock("../../../../src/ts/components/common/ChartJs", () => ({
  ChartJs: () => <div data-testid="chartjs" />,
}));
vi.mock("@tanstack/charts/solid", () => ({
  Chart: (props: { ariaLabel?: string }) => (
    <div data-testid="tanstack-chart" aria-label={props.ariaLabel} />
  ),
}));

import type { NormalizedLocalResult } from "../../../../src/ts/collections/results";

import {
  __testing,
  HistoryChart,
} from "../../../../src/ts/components/pages/account/HistoryChart";
import {
  getUseTanstackCharts,
  setUseTanstackCharts,
} from "../../../../src/ts/dev/chart-parity";
import { getTheme } from "../../../../src/ts/theme/state";
import { blendTwoHexColors } from "../../../../src/ts/utils/colors";
import {
  formatAccuracy,
  formatDecimals,
  formatPercentage,
} from "../../../../src/ts/utils/format";
import { get as getTypingSpeedUnit } from "../../../../src/ts/utils/typing-speed-units";

// the row and settings shapes are module-internal: derive them from the
// builder's signature instead of importing them
type HistoryChartRow = Parameters<
  typeof __testing.buildHistoryChartDefinition
>[0][number];
type HistoryChartSettings = Parameters<
  typeof __testing.buildHistoryChartDefinition
>[1];

const unit = getTypingSpeedUnit("wpm");

const settings: HistoryChartSettings = {
  theme: getTheme(),
  beginAtZero: true,
  typingSpeedUnit: unit,
  speedUnit: "wpm",
  accountChart: ["on", "on", "on", "on"],
};

function makeResult(
  overrides: Partial<NormalizedLocalResult<Mode>> = {},
): NormalizedLocalResult<Mode> {
  return {
    _id: "id-1",
    wpm: 80,
    rawWpm: 85,
    acc: 97.5,
    mode: "words",
    mode2: 20,
    difficulty: "normal",
    punctuation: true,
    language: "english",
    consistency: 90,
    isPb: false,
    timestamp: 1747140000000,
    ...overrides,
  } as NormalizedLocalResult<Mode>;
}

function row(overrides: Partial<HistoryChartRow> = {}): HistoryChartRow {
  return {
    x: 0,
    key: "id-1",
    wpm: 80,
    rawWpm: 85,
    acc: 97.5,
    pb: 100,
    wpmAvg10: 80,
    accAvg10: 97.5,
    wpmAvg100: 80,
    accAvg100: 97.5,
    result: makeResult(),
    ...overrides,
  };
}

// three results, newest first: the PB line steps down 100 -> 80 -> 60
const firstRow = row({
  x: 0,
  key: "id-1",
  wpm: 100,
  rawWpm: 105,
  pb: 100,
  wpmAvg10: 80,
  wpmAvg100: 80,
  acc: 97.5,
});
const secondRow = row({
  x: 1,
  key: "id-2",
  wpm: 80,
  rawWpm: 85,
  pb: 80,
  wpmAvg10: 80,
  wpmAvg100: 80,
  acc: 95,
  result: makeResult({ _id: "id-2" }),
});
const thirdRow = row({
  x: 2,
  key: "id-3",
  wpm: 60,
  rawWpm: 65,
  pb: 60,
  wpmAvg10: 60,
  wpmAvg100: 60,
  acc: 92.5,
  result: makeResult({ _id: "id-3" }),
});
const rows: HistoryChartRow[] = [firstRow, secondRow, thirdRow];

const chartPoint = (
  markId: string,
  datum: HistoryChartRow,
): ChartPoint<HistoryChartRow, number, number> => ({
  key: `${markId}:${datum.key}`,
  markId,
  group: null,
  groupLabel: markId,
  datum,
  datumIndex: 0,
  xValue: datum.x,
  yValue: markId === "wpm" ? datum.wpm : datum.acc,
  x: 0,
  y: 0,
  color: "#ffffff",
});

function findNodes(nodes: readonly SceneNode[], kind: string): SceneNode[] {
  const found: SceneNode[] = [];
  for (const node of nodes) {
    if (node.kind === kind) found.push(node);
    if (node.kind === "group") found.push(...findNodes(node.children, kind));
  }
  return found;
}

describe("__testing.historyLinearScale", () => {
  it("steps the wpm scale from zero in the unit's step size", () => {
    const scale = __testing.historyLinearScale({
      dataMin: 0,
      dataMax: 85.4,
      step: 10,
      beginAtZero: true,
    });

    expect(scale.min).toBe(0);
    expect(scale.max).toBe(90);
    expect(scale.ticks).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90]);
  });

  it("zooms to the data without beginAtZero", () => {
    const scale = __testing.historyLinearScale({
      dataMin: 70,
      dataMax: 85.4,
      step: 10,
    });

    expect(scale.min).toBe(70);
    expect(scale.max).toBe(90);
  });

  it("keeps the full 0..100 tick grid while the acc scale is pinned by the user bounds", () => {
    // speed toggle on: user bounds [0, 100] replace the data limits (92..100)
    // for tick generation: the stepSize maxTicks of the pinned range is 11
    const scale = __testing.historyLinearScale({
      dataMin: 92,
      dataMax: 100,
      step: 10,
      min: 0,
      max: 100,
    });

    expect(scale.min).toBe(0);
    expect(scale.max).toBe(100);
    expect(scale.ticks).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
  });

  it("zooms to the lowest accuracy in steps of five when speed is off", () => {
    // speed toggle off: acc min floor(97/5)*5 = 95, data 97..100
    const scale = __testing.historyLinearScale({
      dataMin: 97,
      dataMax: 100,
      step: 10,
      min: 95,
      max: 100,
    });

    expect(scale.min).toBe(95);
    expect(scale.max).toBe(100);
    expect(scale.ticks).toEqual([95, 100]);
  });

  it("falls back to [0, 1] without data, like Chart.js's empty scale", () => {
    const scale = __testing.historyLinearScale({
      dataMin: NaN,
      dataMax: NaN,
      step: 10,
    });

    expect(scale.min).toBe(0);
    expect(scale.max).toBe(1);
    expect(scale.ticks).toEqual([0, 1]);
  });
});

describe("__testing.buildHistoryChartDefinition", () => {
  it("reverses the x scale and pads it one unit at each end", () => {
    const definition = __testing.buildHistoryChartDefinition(rows, settings);

    const scene = createChartScene(definition as never, {
      width: 800,
      height: 400,
    });

    const x = scene.scales["x"];
    expect(x).toBeDefined();
    expect(x?.domain).toEqual([-1, rows.length]);
    // reversed: the latest result (x 0) sits right of the oldest (x 2)
    expect(x?.map(0) ?? 0).toBeGreaterThan(x?.map(2) ?? 0);
  });

  it("keeps the accuracy axis reversed with the 0..50..100 ticks while speed shows", () => {
    const definition = __testing.buildHistoryChartDefinition(rows, settings);

    const scene = createChartScene(definition as never, {
      width: 800,
      height: 400,
    });

    const acc = scene.scales["acc"];
    expect(acc?.domain).toEqual([0, 100]);
    // reversed: 100 sits below 0
    expect(acc?.map(100) ?? 0).toBeGreaterThan(acc?.map(0) ?? 0);
  });

  it("emits one point per result for the speed dots and the accuracy triangles only", () => {
    const definition = __testing.buildHistoryChartDefinition(rows, settings);

    const scene = createChartScene(definition as never, {
      width: 800,
      height: 400,
    });

    const markIds = new Set(scene.points.map((point) => point.markId));
    // the PB and average lines are decorative: they own no interaction points
    expect([...markIds].sort()).toEqual(["acc", "wpm"]);
    // every result contributes to both series, in newest-first order
    expect(
      scene.points
        .filter((point) => point.markId === "wpm")
        .map((point) => point.yValue as number),
    ).toEqual([100, 80, 60]);
    expect(
      scene.points
        .filter((point) => point.markId === "acc")
        .map((point) => point.yValue as number),
    ).toEqual([97.5, 95, 92.5]);
  });

  it("paints the base series faded and the average lines one shade darker", () => {
    const definition = __testing.buildHistoryChartDefinition(rows, settings);
    const theme = getTheme();

    const scene = createChartScene(definition as never, {
      width: 800,
      height: 400,
    });

    const wpmPoint = scene.points.find((point) => point.markId === "wpm");
    const accPoint = scene.points.find((point) => point.markId === "acc");
    // both average lines show: the base series is the 20% blend
    expect(wpmPoint?.color).toBe(blendTwoHexColors(theme.bg, theme.main, 0.2));
    expect(accPoint?.color).toBe(blendTwoHexColors(theme.bg, theme.sub, 0.2));

    const polylines = findNodes(scene.nodes, "polyline") as { path?: string }[];
    expect(polylines).toHaveLength(5);
    // the four average lines are curved (the Chart.js tension 0.5); the PB
    // line is the only step line: no bezier segments
    expect(polylines.filter((line) => line.path?.includes("C"))).toHaveLength(
      4,
    );
    const pb = polylines.find((line) => !line.path?.includes("C"));
    expect(pb?.path).toBeDefined();
    expect(pb?.path).not.toContain("C");
    // step-after: M x0 y0 L x1 y0 L x1 y1 - horizontal keeps the start y,
    // vertical keeps the previous x
    const segments = (pb?.path ?? "").split("L");
    const moveTo = segments[0]?.trim().split(" ").slice(1).map(Number) ?? [];
    const horizontal = segments[1]?.trim().split(" ").map(Number) ?? [];
    const vertical = segments[2]?.trim().split(" ").map(Number) ?? [];
    expect(horizontal[1]).toBe(moveTo[1]);
    expect(vertical[0]).toBe(horizontal[0]);
  });

  it("unifies the speed and accuracy tooltip, with the date as the title", () => {
    const definition = __testing.buildHistoryChartDefinition(rows, settings);
    const content = definition.tooltip?.content;
    expect(content).toBeDefined();

    const result = content?.([chartPoint("wpm", firstRow)]);

    expect(result?.title).toBe(
      dateFormat(new Date(1747140000000), "dd MMM yyyy HH:mm"),
    );
    // blank lines as spacer rows, the accuracy row between the speed value
    // and the raw speed
    expect(result?.rows).toEqual([
      {
        label: `${settings.speedUnit}:`,
        value: formatDecimals(100, { showDecimalPlaces: true }),
      },
      {
        label: "accuracy:",
        value: formatAccuracy(97.5, { showDecimalPlaces: true }),
      },
      {
        label: "raw:",
        value: formatDecimals(105, { showDecimalPlaces: true }),
      },
      {
        label: "consistency:",
        value: formatPercentage(90, { showDecimalPlaces: true }),
      },
      { label: "\u200b", value: "" },
      { label: "mode:", value: "words 20" },
      { label: "difficulty:", value: "normal" },
      { label: "punctuation:", value: "true" },
      { label: "language:", value: "english" },
    ]);
  });

  it("adds the new personal best row to the unified tooltip when the result is a PB", () => {
    const pbRow = row({ result: makeResult({ isPb: true }) });
    const definition = __testing.buildHistoryChartDefinition([pbRow], {
      ...settings,
      accountChart: ["on", "off", "off", "off"],
    });
    const content = definition.tooltip?.content;
    expect(content).toBeDefined();

    const result = content?.([chartPoint("wpm", pbRow)]);

    expect(result?.rows?.slice(-2)).toEqual([
      { label: "\u200b", value: "" },
      { label: "new personal best", value: "" },
    ]);
  });

  it("keeps the date title while the accuracy rows stand alone when the speed toggle is off", () => {
    const definition = __testing.buildHistoryChartDefinition(rows, {
      ...settings,
      accountChart: ["off", "on", "off", "off"],
    });
    const content = definition.tooltip?.content;
    expect(content).toBeDefined();

    const result = content?.([chartPoint("acc", firstRow)]);

    expect(result?.title).toBe(
      dateFormat(new Date(1747140000000), "dd MMM yyyy HH:mm"),
    );
    // the error rate row only shows while the speed section is hidden
    expect(result?.rows).toEqual([
      {
        label: "error rate:",
        value: formatAccuracy(2.5, { showDecimalPlaces: true }),
      },
      {
        label: "accuracy:",
        value: formatAccuracy(97.5, { showDecimalPlaces: true }),
      },
    ]);
  });

  it("drops every series when its toggle is off", () => {
    const definition = __testing.buildHistoryChartDefinition(rows, {
      ...settings,
      accountChart: ["off", "off", "off", "off"],
    });

    const scene = createChartScene(definition as never, {
      width: 800,
      height: 400,
    });

    expect(scene.points).toHaveLength(0);
    // no series on the scales: the Chart.js empty-scale fallback
    expect(scene.scales["wpm"]?.domain).toEqual([0, 1]);
  });

  it("zooms the accuracy axis to the data when the speed toggle is off", () => {
    const definition = __testing.buildHistoryChartDefinition(rows, {
      ...settings,
      accountChart: ["off", "on", "off", "off"],
    });

    const scene = createChartScene(definition as never, {
      width: 800,
      height: 400,
    });

    // lowest accuracy 92.5 -> floor(92.5/5)*5 = 90
    expect(scene.scales["acc"]?.domain).toEqual([90, 100]);
    expect(scene.scales["acc"]?.ticks.map((it) => it.value)).toEqual([90, 100]);
  });
});

describe("HistoryChart", () => {
  const results = [
    makeResult({ _id: "id-1" }),
    makeResult({ _id: "id-2", wpm: 85, acc: 96 }),
  ];

  afterEach(() => {
    setUseTanstackCharts(false);
  });

  it("renders the Chart.js half by default", () => {
    const { getByTestId, queryByTestId } = render(() => (
      <HistoryChart results={results} beginAtZero typingSpeedUnit={unit} />
    ));

    expect(getUseTanstackCharts()).toBe(false);
    expect(getByTestId("chartjs")).not.toBeNull();
    expect(queryByTestId("tanstack-chart")).toBeNull();
  });

  it("renders the TanStack half when the parity flag is on", () => {
    setUseTanstackCharts(true);

    const { getByTestId, queryByTestId } = render(() => (
      <HistoryChart results={results} beginAtZero typingSpeedUnit={unit} />
    ));

    expect(getUseTanstackCharts()).toBe(true);
    expect(getByTestId("tanstack-chart")).not.toBeNull();
    expect(queryByTestId("chartjs")).toBeNull();
  });
});
