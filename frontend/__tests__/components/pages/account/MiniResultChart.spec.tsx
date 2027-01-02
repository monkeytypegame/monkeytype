import { render } from "@solidjs/testing-library";
import { createChartScene } from "@tanstack/charts/scene";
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
// no canvas in jsdom - the chart halves render test markers
vi.mock("../../../../src/ts/components/common/ChartJs", () => ({
  ChartJs: () => <div data-testid="chartjs" />,
}));
vi.mock("@tanstack/charts/solid", () => ({
  Chart: (props: { ariaLabel?: string }) => (
    <div data-testid="tanstack-chart" aria-label={props.ariaLabel} />
  ),
}));
// the single result comes from a db query; the spec feeds fixed chart data
vi.mock("@tanstack/solid-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/solid-query")>();
  return {
    ...actual,
    // the solid useQuery result is a store backed by a proxy: after the fetch
    // resolves, `data` is the plain value (the AsyncContent reads it that way)
    useQuery: () =>
      ({
        data: (globalThis as { __mockResult?: { chartData: ChartData } })
          .__mockResult,
        isLoading: false,
        isError: false,
        error: undefined,
      }) as never,
  };
});
// the results collection imports the typing state, which fetches layouts the
// jsdom environment can't resolve; the spec only needs the options factory
vi.mock("../../../../src/ts/collections/results", () => ({
  getSingleResultQueryOptions: () => ({
    queryKey: ["mock-result"],
    queryFn: async () => ({}),
  }),
}));

import type { ChartData } from "@monkeytype/schemas/results";
import type { SceneNode } from "@tanstack/charts";

import {
  buildMiniResultChartDefinition,
  MiniResultChart,
} from "../../../../src/ts/components/pages/account/MiniResultChart";
import { Theme } from "../../../../src/ts/constants/themes";
import {
  getUseTanstackCharts,
  setUseTanstackCharts,
} from "../../../../src/ts/dev/chart-parity";
import { hideModal, showModal } from "../../../../src/ts/states/modals";
import { get as getTypingSpeedUnit } from "../../../../src/ts/utils/typing-speed-units";

// the chart data comes in wpm; the unit conversion applies in the definition
const mockChart: ChartData = {
  wpm: [50, 60, 55, 70, 65],
  burst: [60, 70, 66, 84, 78],
  err: [0, 1, 0, 3, 0],
};

const theme = (): Theme =>
  ({
    name: "mock",
    main: "#444444",
    sub: "#222222",
    subAlt: "#111111",
    custom: "#333333",
    error: "#cc0000",
    background: "#000000",
  }) as unknown as Theme;

describe("buildMiniResultChartDefinition", () => {
  const wpm = getTypingSpeedUnit("wpm");

  const scene = (
    beginAtZero: boolean,
    data: ChartData = mockChart,
  ): ReturnType<typeof createChartScene> =>
    createChartScene(
      buildMiniResultChartDefinition(data, {
        theme,
        beginAtZero,
        unitName: "wpm",
        unit: wpm,
      }),
      { width: 800, height: 240 },
    );

  it("declares a left speed scale and a right error scale", () => {
    const definition = buildMiniResultChartDefinition(mockChart, {
      theme,
      beginAtZero: true,
      unitName: "wpm",
      unit: wpm,
    });
    expect(definition.scales.wpm?.side).toBe("left");
    expect(definition.scales.error?.side).toBe("right");
  });

  it("binds the per-second wpm and burst speeds to the left scale", () => {
    const { scales, points } = scene(true);
    const yScale = scales["wpm"] as { map: (v: number) => number } | undefined;
    expect(yScale).toBeDefined();

    // the speed lines are decorative; their dots are the interaction layer
    const wpmPoint = points.find((it) => it.markId === "wpm-points");
    expect(wpmPoint?.x).toBe(
      (scales["x"] as { map: (v: number) => number }).map(1),
    );
    expect(wpmPoint?.y).toBe(
      (yScale as { map: (v: number) => number }).map(50),
    );
    const burstPoint = points.find((it) => it.markId === "burst-points");
    expect(burstPoint?.y).toBe(
      (yScale as { map: (v: number) => number }).map(60),
    );
  });

  it("binds the error counts to the right scale", () => {
    const { scales, nodes } = scene(true);
    const errorScale = scales["error"] as
      | { map: (v: number) => number }
      | undefined;
    expect(errorScale).toBeDefined();

    // the cross is decorative: its arms are centred on the count's position
    // on the error scale (second 2 has one error)
    const flatten = (node: SceneNode): SceneNode[] => [
      node,
      ...(node.kind === "group" ? node.children : []).flatMap(flatten),
    ];
    const all = nodes.flatMap(flatten);
    const arm = all.find((it) => it.kind === "rule" && it.key === "errors:2:a");
    expect(arm?.kind).toBe("rule");
    if (arm?.kind !== "rule") return;
    expect((arm.y1 + arm.y2) / 2).toBe(
      (errorScale as { map: (v: number) => number }).map(1),
    );
  });

  it("follows beginAtZero on the speed scale; the error scale always starts at zero", () => {
    // a fixture without zero errors, so the error scale's fit is observable
    const positiveErr: ChartData = { ...mockChart, err: [2, 1, 4, 3, 5] };
    const build = (
      beginAtZero: boolean,
    ): ReturnType<typeof createChartScene>["scales"] =>
      createChartScene(
        buildMiniResultChartDefinition(positiveErr, {
          theme,
          beginAtZero: beginAtZero,
          unitName: "wpm",
          unit: wpm,
        }),
        { width: 800, height: 240 },
      ).scales;

    const zeroed = build(true);
    const zeroedY = zeroed["wpm"]?.domain as [number, number];
    // the result chart's approach: the max rounds up to the next whole 20
    expect(zeroedY).toEqual([0, 100]);

    const free = build(false);
    const freeY = free["wpm"]?.domain as [number, number];
    // the min floors to the lowest value's twenty
    expect(freeY).toEqual([40, 100]);

    // the error axis ignores beginAtZero: always zero to the max count
    for (const scales of [zeroed, free]) {
      const error = scales["error"]?.domain as [number, number];
      expect(error).toEqual([0, 5]);
    }
  });

  it("ticks the speed axis on whole 20s, thinned to at most 5", () => {
    // mockChart: the scale is pinned to [0, 100], a 100 range needs a 40
    // step to fit in 5 ticks (0, 40, 80)
    const { scales } = scene(true);
    expect(
      (scales["wpm"] as { ticks: { value: number }[] } | undefined)?.ticks.map(
        (it) => it.value,
      ),
    ).toEqual([0, 40, 80]);
  });

  it("caps the error ticks at 5 with a dynamic whole step", () => {
    const manyErr: ChartData = { ...mockChart, err: [2, 5, 7, 10, 4] };
    const { scales } = scene(true, manyErr);
    // a maxErr of 10 needs a step of 3 to fit in 5 ticks (0, 3, 6, 9)
    expect(
      (
        scales["error"] as { ticks: { value: number }[] } | undefined
      )?.ticks.map((it) => it.value),
    ).toEqual([0, 3, 6, 9]);
  });

  it("renders all-zero chart data without crashing (the degenerate domains stay valid)", () => {
    const zeroChart: ChartData = { wpm: [0, 0], burst: [0, 0], err: [0, 0] };

    // like the result chart, the scales pin to the degenerate [0, 0] domain;
    // the library's linear scale handles it without crashing
    const { scales } = scene(true, zeroChart);
    expect(scales["wpm"]).toBeDefined();
    expect(scales["error"]).toBeDefined();
  });

  it("ticks the error axis on whole counts only, like the old precision: 0", () => {
    const ticks = (data: ChartData): { value: number; label: string }[] => {
      const { scales } = scene(true, data);
      return (
        (
          scales["error"] as
            | { ticks: { value: number; label: string }[] }
            | undefined
        )?.ticks.map(({ value, label }) => ({ value, label })) ?? []
      );
    };

    // a single error used to fit 0.0, 0.2, … 1.0 ticks; the labels stay
    // whole too (the default tickFormat would print "0.0")
    expect(ticks({ ...mockChart, err: [0, 1, 0, 0, 0] })).toEqual([
      { value: 0, label: "0" },
      { value: 1, label: "1" },
    ]);
    // whole counts up to the max error (mockChart's max is 3)
    expect(ticks(mockChart).map((it) => it.value)).toEqual([0, 1, 2, 3]);
  });

  it("draws a constant-size cross per positive error and keeps zero-error rows focusable", () => {
    const { nodes, points } = scene(true);

    const flatten = (node: SceneNode): SceneNode[] => [
      node,
      ...(node.kind === "group" ? node.children : []).flatMap(flatten),
    ];
    const all = nodes.flatMap(flatten);
    const arms = all.filter(
      (it) => it.kind === "rule" && it.key.startsWith("errors"),
    );
    // two arms per positive error, none for the zero rows
    expect(arms.length).toBe(4);

    // the speed dots are the interaction layer: one point per row per line,
    // zero-error rows included, so the index-mode tooltip keeps them
    const dotPoints = points.filter(
      (it) => it.markId === "wpm-points" || it.markId === "burst-points",
    );
    expect(dotPoints.length).toBe(10);
  });

  it("curves the speed lines with the shared monotone-X curve", () => {
    const { nodes } = scene(true);

    const flatten = (node: SceneNode): SceneNode[] => [
      node,
      ...(node.kind === "group" ? node.children : []).flatMap(flatten),
    ];
    const all = nodes.flatMap(flatten);

    for (const markId of ["wpm", "burst"]) {
      const line = all.find(
        (it) => it.kind === "polyline" && it.key.startsWith(`${markId}:`),
      );
      expect(line).toBeDefined();
      // the cardinal curve renders cubic bezier segments, not straight lines
      expect(line?.kind === "polyline" ? line.path : undefined).toContain("C");
      // the segment still spans every data point (interaction unchanged)
      expect(line?.kind === "polyline" ? line.points.length : 0).toBe(5);
    }
  });

  it("tooltips per second over all three series, like the chart.js index mode", () => {
    const definition = buildMiniResultChartDefinition(mockChart, {
      theme,
      beginAtZero: true,
      unitName: "wpm",
      unit: wpm,
    });
    expect(definition.focus).toEqual("group-x");

    const { points } = scene(true);
    const wpmPoint = points.find(
      (it) => it.markId === "wpm-points" && it.xValue === 2,
    );
    expect(wpmPoint).toBeDefined();

    const result = definition.tooltip?.content?.([wpmPoint as never]);
    expect(result?.title).toBe("2");
    // dataset label and value apart, like the chart.js default callbacks, in
    // dataset order (errors first, its order 1)
    const rows = result?.rows ?? [];
    expect(rows.map((row) => row.label)).toEqual(["errors:", "wpm:", "burst:"]);
    expect(rows.map((row) => row.value)).toEqual(["1", "60", "70"]);
    // each row carries its series' paint, like the chart.js colour boxes
    const colors = rows.map((row) => row.color);
    expect(colors).toEqual(["#cc0000", "#444444", "#222222"]);
  });
});

describe("MiniResultChart", () => {
  beforeEach(() => {
    showModal("MiniResultChartModal");
    // jsdom has no <dialog> methods
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.show = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
    (globalThis as { __mockResult?: { chartData: ChartData } }).__mockResult = {
      chartData: mockChart,
    };
  });

  afterEach(() => {
    hideModal("MiniResultChartModal");
    setUseTanstackCharts(false);
  });

  it("renders the Chart.js half by default", () => {
    const { getByTestId, queryByTestId } = render(() => (
      <MiniResultChart resultId="mock-result" />
    ));

    expect(getUseTanstackCharts()).toBe(false);
    expect(getByTestId("chartjs")).not.toBeNull();
    expect(queryByTestId("tanstack-chart")).toBeNull();
  });

  it("renders the TanStack half when the parity flag is on", () => {
    setUseTanstackCharts(true);

    const { getByTestId, queryByTestId } = render(() => (
      <MiniResultChart resultId="mock-result" />
    ));

    expect(getUseTanstackCharts()).toBe(true);
    expect(getByTestId("tanstack-chart")).not.toBeNull();
    expect(queryByTestId("chartjs")).toBeNull();
  });
});
