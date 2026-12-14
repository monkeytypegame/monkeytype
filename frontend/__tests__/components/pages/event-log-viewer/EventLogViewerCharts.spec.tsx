import { createChartScene } from "@tanstack/charts/scene";
import { describe, expect, it, vi } from "vitest";

// the page module still carries the Chart.js half behind the parity flag; the
// chart.js packages are CommonJS and only need to satisfy its module-scope
// registration, so stub them
vi.mock("chart.js", () => ({
  BarController: {},
  BarElement: {},
  CartesianScaleOptions: {},
  CategoryScale: {},
  Chart: {
    register: vi.fn(),
    defaults: { animation: {}, elements: { line: {} }, font: {} },
  },
  LinearScale: {},
  LineController: {},
  LineElement: {},
  PointElement: {},
  ScatterController: {},
  TimeScale: {},
  TimeSeriesScale: {},
  Tooltip: {},
  Filler: {},
}));
vi.mock("chartjs-plugin-annotation", () => ({ default: {} }));
vi.mock("chartjs-plugin-trendline", () => ({ default: {} }));
vi.mock("chartjs-adapter-date-fns", () => ({}));
// the page module reaches states/test through the keymap look, whose module
// scope fetches the layout; stub it so importing the page stays offline
vi.mock("../../../../src/ts/states/test", () => ({
  getKeymapLayout: () => ({ layoutNameDisplayString: "" }),
  keymapLayoutObject: { latest: undefined },
}));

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

import {
  __testing,
  type WpmLine,
} from "../../../../src/ts/components/pages/event-log-viewer/EventLogViewerPage";
import { Theme } from "../../../../src/ts/constants/themes";

const theme: Theme = {
  main: "#0f0",
  sub: "#00f",
  text: "#fff",
  bg: "#000",
  error: "#f00",
  subAlt: "#111",
} as Theme;

const size = { width: 400, height: 160 };

describe("buildDistributionChartDefinition", () => {
  const rows = [
    { index: 0, label: "0", count: 3, cumulative: 3, total: 5 },
    { index: 1, label: "1", count: 2, cumulative: 5, total: 5 },
  ];
  const options = {
    theme,
    axisTitle: "ms",
    spec: { edges: [0, 1, 2], axisTitle: "ms", relativeToMedian: false },
    divisor: 1,
    medianMs: null,
    percentiles: [{ value: 0.5, label: "p50", color: theme.sub }],
  };

  it("puts one bar per bucket on the bucket-index x scale", () => {
    const scene = createChartScene(
      __testing.buildDistributionChartDefinition(rows, options) as never,
      size,
    );

    expect(scene.points.map((point) => point.yValue)).toEqual([3, 2]);
    expect(scene.scales["x"]?.domain).toEqual([-0.5, rows.length - 0.5]);
  });

  it("titles the tooltip with the bucket range and the count lines", () => {
    const definition = __testing.buildDistributionChartDefinition(
      rows,
      options,
    );
    const content = definition.tooltip?.content;
    expect(content).toBeDefined();

    const result = content?.([
      {
        datum: rows[0] as never,
        markId: "x",
        groupLabel: "",
        xValue: 0,
        yValue: 3,
        x: 0,
        y: 0,
        color: "",
        key: "",
        datumIndex: 0,
      } as never,
    ]);

    expect(result?.title).toBe("0 - 1ms");
    expect(result?.rows[0]?.label).toBe("3 of 5 (60.0%)");
    expect(result?.rows[1]?.label).toBe("cumulative 60.0%");
  });
});

describe("buildScatterChartDefinition", () => {
  const points = [
    { x: 0, y: 1 },
    { x: 10, y: 5 },
  ];
  const options = {
    theme,
    xTitle: "spacing i (ms)",
    yTitle: "hold (ms)",
    xMax: 10,
    yMax: 5,
    xTickLabels: undefined,
    identityLine: false,
  };

  it("pins both scales from zero and keeps every point", () => {
    const scene = createChartScene(
      __testing.buildScatterChartDefinition(points, options) as never,
      size,
    );

    expect(scene.scales["x"]?.domain).toEqual([0, 10]);
    expect(scene.scales["y"]?.domain).toEqual([0, 5]);
    expect(scene.points.map((point) => point.xValue)).toEqual([0, 10]);
  });

  it("names the axes in the tooltip", () => {
    const definition = __testing.buildScatterChartDefinition(points, options);
    const content = definition.tooltip?.content;

    const result = content?.([
      {
        datum: points[1] as never,
        markId: "x",
        groupLabel: "",
        xValue: 10,
        yValue: 5,
        x: 0,
        y: 0,
        color: "",
        key: "",
        datumIndex: 0,
      } as never,
    ]);

    expect(result?.rows[0]?.label).toBe("spacing i (ms): 10.0, hold (ms): 5.0");
  });
});

describe("buildNearZeroHistogramDefinition", () => {
  const starts = [0, 0.5, 1, 1.5];
  const rows = [
    {
      index: 0,
      start: 0,
      series: "keys",
      seriesIndex: 0,
      count: 4,
      color: theme.main,
    },
    {
      index: 1,
      start: 0.5,
      series: "keys",
      seriesIndex: 0,
      count: 1,
      color: theme.main,
    },
    {
      index: 0,
      start: 0,
      series: "other",
      seriesIndex: 1,
      count: 2,
      color: theme.sub,
    },
  ];
  const options = {
    xTitle: "interval (ms)",
    starts,
    openEnds: false,
    zeroLine: true,
  };

  it("keeps one bar per bin per series", () => {
    const scene = createChartScene(
      __testing.buildNearZeroHistogramDefinition(rows, options) as never,
      size,
    );

    expect(scene.points.map((point) => point.yValue)).toEqual([4, 1, 2]);
  });

  it("titles the tooltip with the bin range and the series count", () => {
    const definition = __testing.buildNearZeroHistogramDefinition(
      rows,
      options,
    );
    const content = definition.tooltip?.content;

    const result = content?.([
      {
        datum: rows[0] as never,
        markId: "x",
        groupLabel: "",
        xValue: 0,
        yValue: 4,
        x: 0,
        y: 0,
        color: "",
        key: "",
        datumIndex: 0,
      } as never,
    ]);

    expect(result?.title).toBe("0 to 0.5ms");
    expect(result?.rows[0]?.label).toBe("keys: 4");
  });
});

describe("buildWpmChartDefinition", () => {
  const points = {
    wpm: [{ x: 0, y: 100 }],
    raw: [{ x: 0, y: 110 }],
    burst: [{ x: 0, y: 90 }],
    errors: [{ x: 0, y: 100, corrected: false }],
  };
  const options = {
    theme,
    xMax: 10,
    yMin: 0,
    yMax: 200,
    hidden: new Set<WpmLine>(),
  };

  it("pins the keypress and wpm scales and keeps the error marker", () => {
    const scene = createChartScene(
      __testing.buildWpmChartDefinition(points, options) as never,
      size,
    );

    expect(scene.scales["x"]?.domain).toEqual([0, 10]);
    expect(scene.scales["y"]?.domain).toEqual([0, 200]);
    expect(scene.points.length).toBeGreaterThan(0);
  });

  it("describes the error marker in the tooltip", () => {
    const definition = __testing.buildWpmChartDefinition(points, options);
    const content = definition.tooltip?.content;

    const errorPoint = {
      datum: points.errors[0] as never,
      markId: "errors",
      groupLabel: "errors",
      xValue: 0,
      yValue: 100,
      x: 0,
      y: 0,
      color: "",
      key: "",
      datumIndex: 0,
    };
    const result = content?.([errorPoint as never]);

    expect(result?.title).toBe("keypress 0");
    expect(result?.rows[0]?.label).toBe("error at 100 wpm");
  });
});
