// static json (layouts...) read from disk, the test state module loads some
import "../../../../__harness__/mock-static";
import type { SceneGroup, SceneNode } from "@tanstack/charts";

import { render } from "@solidjs/testing-library";
import { createChartScene } from "@tanstack/charts/scene";
import { Suspense } from "solid-js";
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

// the tags load after the result shows
const tagNames = vi.hoisted(() => ({
  set: undefined as ((id: string, name: string) => void) | undefined,
}));
vi.mock("../../../../../src/ts/queries/tags", async () => {
  const { createRoot } = await import("solid-js");
  const { createStore } = await import("solid-js/store");
  const [names, setNames] = createRoot(() =>
    createStore<Record<string, { name: string }>>({}),
  );
  tagNames.set = (id, name) => setNames(id, { name });
  return { getTag: (id: string) => names[id] };
});
vi.mock("../../../../../src/ts/queries/user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getLocalPB: () => undefined,
}));
// no canvas in jsdom - show the pb line labels instead
vi.mock("../../../../../src/ts/components/common/ChartJs", () => ({
  ChartJs: (props: {
    options: {
      plugins: {
        annotation: { annotations: { label: { content: string } }[] };
      };
    };
  }) => (
    <div data-testid="chart">
      {props.options.plugins.annotation.annotations
        .map((a) => a.label.content)
        .join("|")}
    </div>
  ),
}));
// the TanStack adapter never mounts in jsdom: render a test marker
vi.mock("@tanstack/charts/solid", () => ({
  Chart: (props: { ariaLabel?: string }) => (
    <div data-testid="tanstack-chart" aria-label={props.ariaLabel} />
  ),
}));

import {
  __testing,
  ResultChart,
} from "../../../../../src/ts/components/pages/test/result/ResultChart";
import {
  getUseTanstackCharts,
  setUseTanstackCharts,
} from "../../../../../src/ts/dev/chart-parity";
import { setResultState } from "../../../../../src/ts/states/result";
import { CompletedResult } from "../../../../../src/ts/states/test";
import { getTheme } from "../../../../../src/ts/theme/state";
import { blendTwoHexColors } from "../../../../../src/ts/utils/colors";
import { get as getTypingSpeedUnit } from "../../../../../src/ts/utils/typing-speed-units";

// the options shape is module-internal: derive it from the builder's
// signature instead of importing it
type ResultChartDefinitionOptions = Parameters<
  typeof __testing.buildResultChartDefinition
>[1];

type ChartData = Parameters<typeof __testing.buildResultChartDefinition>[0];

const unit = getTypingSpeedUnit("wpm");

const vis = {
  raw: true,
  burst: true,
  errors: true,
  pbLine: true,
  tagPbLine: true,
};

const options: ResultChartDefinitionOptions = {
  theme: getTheme(),
  vis,
  pbLines: [],
  funboxContent: undefined,
  min: 0,
  max: 120,
  unitName: "wpm",
  unit,
};

function chartData(overrides: Partial<ChartData> = {}): ChartData {
  return {
    labels: ["1", "2", "3", "4"],
    wpm: [100, 80, 60, 40],
    raw: [105, 85, 65, 45],
    burst: [110, 90, 70, 50],
    err: [0, 1, 0, 3],
    ...overrides,
  };
}

function scene(
  overrides: Partial<ResultChartDefinitionOptions> = {},
  dataOverrides: Partial<ChartData> = {},
): ReturnType<typeof createChartScene> {
  return createChartScene(
    __testing.buildResultChartDefinition(chartData(dataOverrides), {
      ...options,
      ...overrides,
    }),
    { width: 800, height: 200 },
  );
}

function findNodes(nodes: readonly SceneNode[], kind: string): SceneNode[] {
  const found: SceneNode[] = [];
  for (const node of nodes) {
    if (node.kind === kind) found.push(node);
    if (node.kind === "group") found.push(...findNodes(node.children, kind));
  }
  return found;
}

describe("__testing.getMinMax", () => {
  it("rounds the max up to the next twenty and floors the min at zero with startGraphsAtZero", () => {
    const data = chartData({ wpm: [100, 80], raw: [105], burst: [90] });
    const { min, max } = __testing.getMinMax(data, vis, [], unit, true);
    expect(max).toBe(120);
    expect(min).toBe(0);
  });

  it("zooms to the data without startGraphsAtZero", () => {
    const data = chartData({ wpm: [100, 80], raw: [105], burst: [90] });
    const { min, max } = __testing.getMinMax(data, vis, [], unit, false);
    // the min floors to the lowest value's twenty
    expect(min).toBe(80);
    expect(max).toBe(120);
  });

  it("leaves the hidden series out of the bounds", () => {
    const data = chartData({ wpm: [100, 80], raw: [500], burst: [500] });
    const { min, max } = __testing.getMinMax(
      data,
      { ...vis, raw: false, burst: false },
      [],
      unit,
      false,
    );
    expect(min).toBe(80);
    expect(max).toBe(100);
  });

  it("lifts the max above a PB line close to the data", () => {
    const data = chartData({ wpm: [100] });
    const pbLines = [
      {
        id: "lpb",
        value: 105,
        content: "",
        position: "center" as const,
        xAdjust: 0,
        visible: true,
      },
    ];
    const { max } = __testing.getMinMax(data, vis, pbLines, unit, false);
    // the PB line sits within unit.fromWpm(20) of the data max: the scale
    // lifts to maxLine + 20 wpm, rounded up to the next twenty
    expect(max).toBe(140);
  });

  it("ignores hidden PB lines", () => {
    const data = chartData({ wpm: [100] });
    const pbLines = [
      {
        id: "lpb",
        value: 105,
        content: "",
        position: "center" as const,
        xAdjust: 0,
        visible: false,
      },
    ];
    // only the wpm series shows: the hidden PB line must not lift the max
    const { max } = __testing.getMinMax(
      data,
      { ...vis, raw: false, burst: false },
      pbLines,
      unit,
      false,
    );
    expect(max).toBe(100);
  });
});

describe("__testing.buildResultChartDefinition", () => {
  it("places one x slot per timer-boundary label and caps the wpm ticks at 5", () => {
    const built = scene();

    const x = built.scales["x"];
    expect(x).toBeDefined();
    // the point scale maps each label to its own slot, in order
    const positions = ["1", "2", "3", "4"].map((it) => x?.map(it) ?? 0);
    expect(
      positions.every((p, i) => i === 0 || p > (positions[i - 1] ?? 0)),
    ).toBe(true);

    // the raw and burst marks bind the wpm scale now: one left axis for all
    // of them, pinned to the bounds with at most 5 whole-20s ticks: the
    // 0-120 range needs a 40 step to fit (0, 40, 80, 120)
    expect(built.scales["wpm"]?.domain).toEqual([0, 120]);
    expect(
      (
        built.scales["wpm"] as { ticks: { value: number }[] } | undefined
      )?.ticks.map((it) => it.value),
    ).toEqual([0, 40, 80, 120]);
  });

  it("pins the wpm scale viewport to a 0 floor", () => {
    // the zoomed bounds (startGraphsAtZero off): the cardinal curve
    // overshoots below the data's floor, so the viewport keeps the plot's
    // floor at 0 like the account daily activity chart
    const built = scene({ min: 80 });

    expect(built.scales["wpm"]?.domain).toEqual([0, 120]);
    // the empty-result bounds (min/max NaN) skip the viewport; the
    // library's default scale stays valid
    const empty = scene({ min: NaN, max: NaN });
    expect(empty.scales["wpm"]?.domain[0]).toBeGreaterThanOrEqual(0);
  });

  it("keeps the error scale on the right", () => {
    const built = scene();

    // raw and burst share the wpm scale: no separate (hidden) scales remain
    expect(built.scales["raw"]).toBeUndefined();
    expect(built.scales["burst"]).toBeUndefined();
    // the error scale starts at zero and ends at the most errors in a second
    expect(built.scales["error"]?.domain?.[0]).toBe(0);
    expect(built.scales["error"]?.domain?.[1]).toBe(3);
    expect(built.scales["error"]?.ticks.map((it) => it.value)).toEqual([
      0, 1, 2, 3,
    ]);
  });

  it("caps the error ticks at 5 with a dynamic whole step", () => {
    const built = scene({}, { err: [2, 5, 7, 10, 4, 6, 8, 9, 1, 3, 5, 7] });

    // maxErr of 10 needs a step of 3 to fit in 5 ticks (0, 3, 6, 9)
    expect(built.scales["error"]?.domain?.[1]).toBe(10);
    expect(built.scales["error"]?.ticks.map((it) => it.value)).toEqual([
      0, 3, 6, 9,
    ]);
  });

  it("does not clip the error crosses to the plot bounds", () => {
    const built = scene();

    // the wpm viewport pins its scale, so the library wraps the wpm-bound
    // marks in viewport-clip groups; the error scale must stay unpinned so
    // the edge crosses' arms paint past the plot's left and right edges
    // like the Chart.js half's clip: false datasets
    const errorsInsideClip = findNodes(built.nodes, "group")
      .filter((group) => group.key.startsWith("viewport-clip"))
      .some((clip) =>
        findNodes(
          (clip as { children?: readonly SceneNode[] }).children ?? [],
          "group",
        ).some((group) => group.key === "errors"),
      );
    expect(errorsInsideClip).toBe(false);
    expect(
      findNodes(built.nodes, "group").some((g) => g.key === "errors"),
    ).toBe(true);
  });

  it("hides the error scale when there are no errors", () => {
    const axisText = (data: ChartData): string[] => {
      const built = createChartScene(
        __testing.buildResultChartDefinition(data, options),
        { width: 800, height: 200 },
      );
      const texts: string[] = [];
      const walk = (nodes: readonly SceneNode[]): void => {
        for (const node of nodes) {
          if (node.kind === "label") {
            texts.push(node.text);
          }
          if (node.kind === "group") walk(node.children);
        }
      };
      walk(built.nodes);
      return texts;
    };

    // the axis shows with errors...
    expect(axisText(chartData())).toContain("Errors");
    // ...and hides when every error count is zero (or the data is empty)
    expect(axisText(chartData({ err: [0, 0, 0, 0] }))).not.toContain("Errors");
    expect(axisText(chartData({ err: [] }))).not.toContain("Errors");
  });

  it("paints the series back to front like the Chart.js order values", () => {
    const built = scene();

    const groups: SceneGroup[] = [];
    const walk = (nodes: readonly SceneNode[]): void => {
      for (const node of nodes) {
        if (node.kind === "group") {
          groups.push(node);
          walk(node.children);
        }
      }
    };
    walk(built.nodes);
    const classNames = groups.map((group) => group.className);
    // the burst area sits under the wpm line (the raw line is a line too):
    // the area group comes first in the paint order
    expect(classNames.indexOf("ts-chart__area")).toBeLessThan(
      classNames.indexOf("ts-chart__line"),
    );
    // the error crosses paint over the speed lines
    expect(classNames.indexOf("ts-chart__error-cross")).toBeGreaterThan(
      classNames.indexOf("ts-chart__line"),
    );
  });

  it("paints the burst area at its fill's own alpha", () => {
    const built = scene();

    const areas = findNodes(built.nodes, "area");
    expect(areas).toHaveLength(1);
    const style = (
      areas[0] as { style?: { fill?: string; fillOpacity?: number } }
    ).style;
    // the area's alpha lives in the fill colour (subAlt blended with a
    // transparent stop): the mark's default 0.2 fillOpacity would multiply
    // it down to 10%, invisible over the plot background
    expect(style?.fill).toBe(
      blendTwoHexColors(getTheme().subAlt, `${getTheme().subAlt}00`, 0.5),
    );
    expect(style?.fillOpacity).toBe(1);
  });

  it("fills the burst area down to the scale floor, never below the plot", () => {
    // the wpm viewport pins the plot's floor to 0 even when the scale's own
    // domain doesn't start there: the fill baseline is 0 (the plot's bottom
    // edge), and the curve's overshoot below it is clipped
    const built = createChartScene(
      __testing.buildResultChartDefinition(chartData(), {
        ...options,
        min: 40,
      }),
      { width: 800, height: 200 },
    );

    const areas = findNodes(built.nodes, "area");
    expect(areas).toHaveLength(1);
    const ys = (
      areas[0] as { points: readonly (readonly [number, number])[] }
    ).points.map(([, y]) => y);
    const bottom = built.chart.y + built.chart.height;
    expect(Math.max(...ys)).toBeCloseTo(bottom, 5);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(built.chart.y);
  });

  it("badges the PB labels like the Chart.js annotation label", () => {
    const built = scene({
      pbLines: [
        {
          id: "lpb",
          value: 110,
          content: " PB: 110.00 ",
          position: "center" as const,
          xAdjust: 0,
          visible: true,
        },
      ],
    });

    // the mock measurer reports text.length * 6 wide and 10 tall
    const rects = findNodes(built.nodes, "rect");
    expect(rects).toHaveLength(1);
    // the axis tick labels are labels too: the badge's own label is the one
    // carrying the PB line's content
    const pbLabels = findNodes(built.nodes, "label").filter((it) =>
      String((it as { text?: string }).text).includes("PB:"),
    );
    expect(pbLabels).toHaveLength(1);

    const rect = rects[0] as {
      x: number;
      y: number;
      width: number;
      height: number;
      radius?: number;
      style?: { fill?: string };
    };
    const label = pbLabels[0] as { x: number; y: number; text: string };
    // the badge is the measured ink box plus the padding on every side
    expect(rect.width).toBe(label.text.length * 6 + 20);
    expect(rect.height).toBe(20);
    expect(rect.radius).toBe(3);
    // the pill sits behind its label: the label is centred in it
    expect(rect.x).toBeLessThan(label.x);
    expect(rect.y).toBeLessThan(label.y);
    expect(rect.style?.fill).toBe(getTheme().sub);
  });

  it("drops PB lines outside the scale, like the Chart.js clip", () => {
    // a local PB far above the data max: the scene's margin solver would
    // reserve space for its badge and collapse the plot, so the row is
    // dropped instead (the Chart.js half clips the annotation away)
    const built = createChartScene(
      __testing.buildResultChartDefinition(chartData(), {
        ...options,
        pbLines: [
          {
            id: "lpb",
            value: 500,
            content: " PB: 500.00 ",
            position: "center" as const,
            xAdjust: 0,
            visible: true,
          },
        ],
      }),
      { width: 800, height: 200 },
    );

    expect(
      findNodes(built.nodes, "label").filter((it) =>
        String((it as { text?: string }).text).includes("PB:"),
      ),
    ).toHaveLength(0);
    // the plot keeps its height instead of collapsing to a sliver
    expect(built.chart.height).toBeGreaterThan(100);
  });

  it("keeps the funbox label plain, like the Chart.js annotation", () => {
    const built = scene({ funboxContent: "dig" });

    // the badge mark paints one rect per PB line; with no PB lines the funbox
    // label is the chart's only label of its own, and paints no badge
    expect(findNodes(built.nodes, "rect")).toHaveLength(0);
    expect(
      findNodes(built.nodes, "label").filter((it) =>
        String((it as { text?: string }).text).includes("dig"),
      ),
    ).toHaveLength(1);
  });

  it("drops each series when its toggle is off", () => {
    const built = scene({
      vis: { ...vis, raw: false, burst: false, errors: false },
    });

    // the wpm line and its dots stay; the error crosses own no scene output
    const crossGroups = built.nodes.filter(
      (node) =>
        node.kind === "group" && node.className === "ts-chart__error-cross",
    );
    expect(crossGroups).toHaveLength(0);
    // the raw and burst lines are gone: one line group (wpm) remains
    const lines = findNodes(built.nodes, "polyline");
    expect(lines).toHaveLength(1);
  });

  it("draws the PB rule lines and the plain-text labels over the datasets", () => {
    const pbLines = [
      {
        id: "lpb",
        value: 110,
        content: " PB: 110.00 ",
        position: "center" as const,
        xAdjust: 0,
        visible: true,
      },
      {
        id: "tpb",
        value: 90,
        content: "speed PB: 90.00",
        position: "start" as const,
        xAdjust: 15,
        visible: true,
      },
    ];
    const built = scene({ pbLines, funboxContent: "querty" });

    // the PB rules: one rule per visible PB line, in the rule-y group
    const ruleGroups = findNodes(built.nodes, "group").filter(
      (group) =>
        (group as unknown as { className?: string }).className ===
        "ts-chart__rule ts-chart__rule-y",
    );
    expect(ruleGroups).toHaveLength(1);
    const rules = findNodes(
      (ruleGroups[0] as unknown as { children: SceneNode[] }).children,
      "rule",
    );
    expect(rules).toHaveLength(2);

    // the labels are plain text (the badge background is the recorded
    // deviation): the funbox name and both PB labels
    const texts = findNodes(built.nodes, "label")
      .map((label) => (label as unknown as { text?: string }).text)
      .filter((text): text is string => text !== undefined);
    expect(texts).toContain("PB: 110.00");
    expect(texts).toContain("speed PB: 90.00");
    expect(texts).toContain("querty");
  });

  it("keeps the per-second tooltip over the visible series, titled by the label", () => {
    const definition = __testing.buildResultChartDefinition(chartData(), {
      ...options,
    });
    const content = definition.tooltip?.content;
    expect(content).toBeDefined();

    const row = {
      label: "2",
      wpm: 80,
      raw: 85,
      burst: 90,
      err: 1,
    };
    const point = {
      key: "k",
      markId: "wpm-points",
      group: null,
      groupLabel: "wpm-points",
      datum: row,
      datumIndex: 1,
      xValue: "2",
      yValue: 80,
      x: 0,
      y: 0,
      color: "#ffffff",
    };

    expect(content?.([point as never])).toEqual({
      title: "2",
      rows: [
        { label: "wpm:", value: "80", color: getTheme().main },
        { label: "raw:", value: "85", color: `${getTheme().main}99` },
        { label: "errors:", value: "1", color: getTheme().error },
        {
          label: "burst:",
          value: "90",
          color: blendTwoHexColors(
            getTheme().subAlt,
            `${getTheme().subAlt}00`,
            0.5,
          ),
        },
      ],
    });
  });

  it("keeps the hidden series out of the tooltip", () => {
    const definition = __testing.buildResultChartDefinition(chartData(), {
      ...options,
      vis: { ...vis, raw: false, errors: false },
    });
    const content = definition.tooltip?.content;
    expect(content).toBeDefined();

    const result = content?.([
      {
        datum: { label: "1", wpm: 100, raw: 105, burst: 110, err: 0 },
      } as never,
    ]);

    expect(result?.rows).toEqual([
      { label: "wpm:", value: "100", color: getTheme().main },
      {
        label: "burst:",
        value: "110",
        color: blendTwoHexColors(
          getTheme().subAlt,
          `${getTheme().subAlt}00`,
          0.5,
        ),
      },
    ]);
  });

  it("keeps the scales valid for the empty result", () => {
    const built = createChartScene(
      __testing.buildResultChartDefinition(
        { labels: [], wpm: [], raw: [], burst: [], err: [] },
        { ...options, min: NaN, max: NaN },
      ),
      { width: 800, height: 200 },
    );

    // the non-finite bounds skip the viewport: the fallback [0, 1] domain
    // keeps the library's linear scale valid
    expect(built.scales["wpm"]?.domain).toEqual([0, 1]);
    expect(built.points).toHaveLength(0);
  });
});

describe("ResultChart (parity flag)", () => {
  afterEach(() => {
    setUseTanstackCharts(false);
  });

  it("renders the TanStack half when the flag is on", () => {
    setUseTanstackCharts(true);

    const { getByTestId } = render(() => (
      <ResultChart
        result={
          {
            mode: "time",
            mode2: "15",
            funbox: [],
            chartData: "toolong",
          } as unknown as CompletedResult
        }
        eventLog={[] as never}
      />
    ));

    expect(getUseTanstackCharts()).toBe(true);
    expect(getByTestId("tanstack-chart")).not.toBeNull();
  });
});

describe("ResultChart", () => {
  afterEach(() => {
    setResultState("tags", []);
  });

  it("draws the chart before tags load, adds tag pb lines when they arrive", () => {
    setResultState("tags", [{ id: "tag1", isPb: false, chartPb: 100 }]);

    const { queryByTestId, getByTestId, queryByText } = render(() => (
      <Suspense fallback={<div>suspended</div>}>
        <ResultChart
          result={
            {
              mode: "time",
              mode2: "15",
              funbox: [],
              chartData: "toolong",
            } as unknown as CompletedResult
          }
          eventLog={[] as never}
        />
      </Suspense>
    ));

    expect(queryByText("suspended")).toBeNull();
    expect(queryByTestId("chart")).not.toBeNull();
    expect(getByTestId("chart")).not.toHaveTextContent("PB");

    tagNames.set?.("tag1", "speed");

    expect(getByTestId("chart")).toHaveTextContent("speed PB: 100.00");
  });
});
