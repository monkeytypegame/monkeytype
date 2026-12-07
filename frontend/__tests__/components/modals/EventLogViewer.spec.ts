import {
  type ChartPoint,
  type ChartValue,
  type SceneNode,
} from "@tanstack/charts";
import { createChartScene } from "@tanstack/charts/scene";
import { describe, expect, it, vi } from "vitest";

// no canvas in jsdom - the chart.js halves register against stub controllers
vi.mock("chart.js", () => {
  const Chart = { register: vi.fn() };
  return {
    BarController: vi.fn(),
    BarElement: vi.fn(),
    CategoryScale: vi.fn(),
    LinearScale: vi.fn(),
    LineElement: vi.fn(),
    PointElement: vi.fn(),
    ScatterController: vi.fn(),
    Tooltip: vi.fn(),
    Chart,
  };
});
vi.mock("chartjs-plugin-annotation", () => ({ default: vi.fn() }));
// the Chart.js half renders a test marker, never a canvas
vi.mock("../../../src/ts/components/common/ChartJs", () => ({
  ChartJs: () => null,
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

import { __testing } from "../../../src/ts/components/modals/EventLogViewerModal";
import { getTheme } from "../../../src/ts/theme/state";

type DistributionBarRow = Parameters<
  typeof __testing.buildDistributionHistogramDefinition
>[0][number];
type PercentileMarkerRow = Parameters<
  typeof __testing.buildDistributionHistogramDefinition
>[1][number];
type HistogramOptions = Parameters<
  typeof __testing.buildDistributionHistogramDefinition
>[2];
type ScatterPoint = Parameters<
  typeof __testing.buildScatterChartDefinition
>[0][number];
type ScatterSettings = Parameters<
  typeof __testing.buildScatterChartDefinition
>[1];

const theme = getTheme();

const histogramOptions: HistogramOptions = {
  theme,
  axisTitle: "× median",
};

function barRow(
  overrides: Partial<DistributionBarRow> = {},
): DistributionBarRow {
  return {
    label: "0",
    count: 0,
    cumulative: 0,
    total: 0,
    title: "0 - 0.1× median",
    medianNote: null,
    ...overrides,
  };
}

function percentileRow(
  overrides: Partial<PercentileMarkerRow> = {},
): PercentileMarkerRow {
  return { position: 0, label: "p50", color: theme.text, ...overrides };
}

function scene(
  definition: unknown,
  width = 400,
  height = 160,
): ReturnType<typeof createChartScene> {
  return createChartScene(definition as never, { width, height });
}

function findNodes(nodes: readonly SceneNode[], kind: string): SceneNode[] {
  const found: SceneNode[] = [];
  for (const node of nodes) {
    if (node.kind === kind) found.push(node);
    if (node.kind === "group") found.push(...findNodes(node.children, kind));
  }
  return found;
}

const chartPoint = <
  TDatum,
  TXValue extends ChartValue,
  TYValue extends ChartValue,
>(
  markId: string,
  datum: TDatum,
  xValue: TXValue,
  yValue: TYValue,
): ChartPoint<TDatum, TXValue, TYValue> => ({
  key: `${markId}:0`,
  markId,
  group: null,
  groupLabel: markId,
  datum,
  datumIndex: 0,
  xValue,
  yValue,
  x: 0,
  y: 0,
  color: "#ffffff",
});

describe("__testing.integerTicks", () => {
  it("steps by one while five ticks cover the maximum", () => {
    expect(__testing.integerTicks(4)).toEqual([0, 1, 2, 3, 4]);
  });

  it("steps by two over five ticks once four alone overflows", () => {
    expect(__testing.integerTicks(7)).toEqual([0, 2, 4, 6, 8]);
  });

  it("steps by fifty on a few hundred counts", () => {
    expect(__testing.integerTicks(180)).toEqual([0, 50, 100, 150, 200]);
  });
});

describe("__testing.buildDistributionHistogramDefinition", () => {
  const firstBar = barRow({
    label: "0",
    count: 3,
    cumulative: 3,
    total: 9,
    title: "0 - 0.1× median",
    medianNote: "median 12.0ms, so 0 - 3ms",
  });
  const middleBar = barRow({
    label: "1",
    count: 5,
    cumulative: 8,
    total: 9,
    title: "1 - 2× median",
    medianNote: "median 12.0ms, so 12 - 24ms",
  });
  const lastBar = barRow({
    label: "2+",
    count: 1,
    cumulative: 9,
    total: 9,
    title: "2+× median and over",
    medianNote: "median 12.0ms, so 24ms and over",
  });
  const rows: DistributionBarRow[] = [firstBar, middleBar, lastBar];
  const percentiles: PercentileMarkerRow[] = [
    percentileRow({ position: -0.2, label: "p10", color: theme.sub }),
    percentileRow({ position: 0.75, label: "p50", color: theme.text }),
    percentileRow({ position: 2, label: "p90", color: theme.sub }),
  ];

  it("pins the y scale to whole ticks from zero, like beginAtZero + precision 0", () => {
    const s = scene(
      __testing.buildDistributionHistogramDefinition(
        rows,
        percentiles,
        histogramOptions,
      ),
    );

    const y = s.scales["y"];
    expect(y?.domain).toEqual([0, 6]);
    expect(y?.ticks.map((tick) => tick.value)).toEqual([0, 2, 4, 6]);
  });

  it("maps the hidden percentile scale onto the band's category-index space", () => {
    const s = scene(
      __testing.buildDistributionHistogramDefinition(
        rows,
        percentiles,
        histogramOptions,
      ),
    );

    const x = s.scales["x"];
    const percentile = s.scales["percentile"];
    expect(percentile).toBeDefined();
    expect(percentile?.domain).toEqual([-0.5, rows.length - 0.5]);
    // category i's centre lines up with the band's centre for label i
    rows.forEach((row, index) => {
      expect(percentile?.map(index)).toBeCloseTo(x?.map(row.label) ?? 0);
    });
  });

  it("paints one bar per bucket and keeps the percentile rules and labels decorative", () => {
    const s = scene(
      __testing.buildDistributionHistogramDefinition(
        rows,
        percentiles,
        histogramOptions,
      ),
    );

    const rects = findNodes(s.nodes, "rect");
    expect(rects).toHaveLength(rows.length);
    // the rules and their labels own no interaction points: only the bars do
    const markIds = new Set(s.points.map((point) => point.markId));
    expect([...markIds]).toHaveLength(1);
    // three percentile rules are painted
    expect(
      findNodes(s.nodes, "rule").filter((node) =>
        node.key?.includes("percentile"),
      ),
    ).toHaveLength(3);
    // three percentile labels are painted
    expect(
      findNodes(s.nodes, "label").filter((node) =>
        node.key?.includes("percentileLabels"),
      ),
    ).toHaveLength(3);
  });

  it("emits no percentile marks for empty percentiles", () => {
    const s = scene(
      __testing.buildDistributionHistogramDefinition(
        rows,
        [],
        histogramOptions,
      ),
    );

    expect(
      findNodes(s.nodes, "rule").filter((node) =>
        node.key?.includes("percentile"),
      ),
    ).toHaveLength(0);
  });

  it("titles the tooltip with the bucket range and rows with the count lines", () => {
    const definition = __testing.buildDistributionHistogramDefinition(
      rows,
      percentiles,
      histogramOptions,
    );
    const content = definition.tooltip?.content;
    expect(content).toBeDefined();

    // the median note leads the spacing charts; duration rows carry none
    const withNote = content?.([
      chartPoint<DistributionBarRow, string, number>(
        "bar",
        firstBar,
        firstBar.label,
        3,
      ),
    ]);
    expect(withNote?.title).toBe("0 - 0.1× median");
    expect(withNote?.rows).toEqual([
      { label: "", value: "median 12.0ms, so 0 - 3ms" },
      { label: "", value: "3 of 9 (33.3%)" },
      { label: "", value: "cumulative 33.3%" },
    ]);

    const last = content?.([
      chartPoint<DistributionBarRow, string, number>(
        "bar",
        lastBar,
        lastBar.label,
        1,
      ),
    ]);
    expect(last?.title).toBe("2+× median and over");
    expect(last?.rows).toEqual([
      { label: "", value: "median 12.0ms, so 24ms and over" },
      { label: "", value: "1 of 9 (11.1%)" },
      { label: "", value: "cumulative 100.0%" },
    ]);
  });
});

describe("__testing.buildScatterChartDefinition", () => {
  const points: ScatterPoint[] = [
    { x: 10, y: 20 },
    { x: 30, y: 40 },
    { x: 50, y: 10 },
  ];

  const baseSettings: ScatterSettings = {
    theme,
    xTitle: "spacing i (ms)",
    yTitle: "spacing i+1 (ms)",
    identityLine: false,
  };

  it("pins both scales from zero to the given maxima", () => {
    const s = scene(
      __testing.buildScatterChartDefinition(points, {
        ...baseSettings,
        xMax: 60,
        yMax: 50,
      }),
    );

    expect(s.scales["x"]?.domain).toEqual([0, 60]);
    expect(s.scales["y"]?.domain).toEqual([0, 50]);
  });

  it("falls back to a zero-based data domain without maxima", () => {
    const s = scene(
      __testing.buildScatterChartDefinition(points, baseSettings),
    );

    expect(s.scales["x"]?.domain).toEqual([0, 50]);
    expect(s.scales["y"]?.domain).toEqual([0, 40]);
  });

  it("emits one dot per point and no interaction points from the identity line", () => {
    const s = scene(
      __testing.buildScatterChartDefinition(points, {
        ...baseSettings,
        xMax: 60,
        yMax: 50,
        identityLine: true,
      }),
    );

    expect(s.points.map((point) => point.yValue)).toEqual([20, 40, 10]);
    expect(new Set(s.points.map((point) => point.markId))).toHaveLength(1);
  });

  it("paints the dashed identity line only when it is finite and enabled", () => {
    const withLine = scene(
      __testing.buildScatterChartDefinition(points, {
        ...baseSettings,
        xMax: 60,
        yMax: 50,
        identityLine: true,
      }),
    );
    // the link mark paints its segment as a rule node
    const identityRules = (nodes: readonly SceneNode[]): number =>
      findNodes(nodes, "rule").filter((node) => node.key?.startsWith("link"))
        .length;
    expect(identityRules(withLine.nodes)).toBe(1);

    // no identity line when disabled
    const without = scene(
      __testing.buildScatterChartDefinition(points, baseSettings),
    );
    expect(identityRules(without.nodes)).toBe(0);

    // no identity line when neither axis carries a finite maximum
    const unbounded = scene(
      __testing.buildScatterChartDefinition(points, {
        ...baseSettings,
        identityLine: true,
      }),
    );
    expect(identityRules(unbounded.nodes)).toBe(0);
  });

  it("maps the per-key x tick labels through the tick format", () => {
    const definition = __testing.buildScatterChartDefinition(points, {
      ...baseSettings,
      xTickLabels: ["A", "B", "C"],
    });

    // the definition's x axis ticks carry the labels
    const axisTicks = (
      definition as {
        scales?: Record<
          string,
          { axis?: { ticks?: { format?: (value: number) => string } } }
        >;
      }
    ).scales?.["x"]?.axis?.ticks?.format;
    expect(axisTicks?.(0)).toBe("A");
    expect(axisTicks?.(2)).toBe("C");
  });

  it("shows the raw x value in the tooltip, or the key label on per-key charts", () => {
    const plain = __testing.buildScatterChartDefinition(points, baseSettings);
    const plainContent = plain.tooltip?.content;
    expect(plainContent).toBeDefined();
    expect(
      plainContent?.([
        chartPoint<ScatterPoint, number, number>(
          "dot",
          { x: 10, y: 20 },
          10,
          20,
        ),
      ])?.rows,
    ).toEqual([
      { label: "spacing i (ms)", value: "10.0" },
      { label: "spacing i+1 (ms)", value: "20.0" },
    ]);

    // per-key charts carry column indices as x, not milliseconds
    const perKey = __testing.buildScatterChartDefinition([{ x: 1, y: 40 }], {
      ...baseSettings,
      xTickLabels: ["A", "B", "C"],
    });
    const perKeyContent = perKey.tooltip?.content;
    expect(perKeyContent).toBeDefined();
    expect(
      perKeyContent?.([
        chartPoint<ScatterPoint, number, number>("dot", { x: 1, y: 40 }, 1, 40),
      ])?.rows,
    ).toEqual([
      { label: "spacing i (ms)", value: "B" },
      { label: "spacing i+1 (ms)", value: "40.0" },
    ]);
  });
});
