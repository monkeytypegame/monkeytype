import { createMark } from "@tanstack/charts";
import type { ChartMark, SceneGroup, SceneRule } from "@tanstack/charts";

/**
 * Axis tick stubs painted as a mark, so they sit under the other marks.
 *
 * The library paints its axes (tick stubs included) above every mark: a line
 * drawn along the plot edge (eg. a speed of 0) gets crossed by the stubs.
 * Chart.js paints its ticks under the datasets. Turn the axis' own stubs off
 * (`ticks: { line: false }`, padding raised by the stub size so the labels
 * keep their place) and add this mark first in the marks list.
 */
type AxisTickStubsOptions = {
  /** Stable mark id. Defaults to `axis-tick-stubs-<n>`. */
  id?: string;
  /** The scale whose ticks get stubs, eg. "x" or a named y scale. */
  scale: string;
  /** The plot edge the axis sits on; the stubs point away from the plot. */
  side: "top" | "bottom" | "left" | "right";
  /** Stub length in pixels. Defaults to 4, the library's tick size. */
  size?: number;
};

/** Size of the library's own tick stubs, for the label padding to replace. */
export const AXIS_TICK_STUB_SIZE = 8;

/**
 * An axis' ticks config that turns its own stubs off and raises the label
 * padding by the stub size, so the {@link axisTickStubs} mark can paint
 * them under the datasets instead, like Chart.js does.
 */
export const AXIS_LIBRARY_TICK_STUBS_OFF = {
  line: false,
  padding: AXIS_TICK_STUB_SIZE + 4,
} as const;

/**
 * Speed-scale ticks: whole 20s from the scale floor to its ceiling, thinned
 * by a multiple-of-20 step until at most 5 fit (the step grows so
 * range/step <= 4).
 */
export function wholeTwentyTicks(min: number, max: number): number[] {
  const step = 20 * Math.max(1, Math.ceil((max - min) / (20 * 4)));
  return Array.from(
    { length: Math.floor((max - min) / step) + 1 },
    (_, i) => min + i * step,
  );
}

/**
 * Error-scale ticks: whole counts from 0 to the max error count, thinned by
 * a whole step until at most 5 fit (the step grows so maxErr/step <= 4).
 */
export function wholeErrorTicks(maxErr: number): number[] {
  const step = Math.max(1, Math.ceil(maxErr / 4));
  return Array.from(
    { length: Math.floor(maxErr / step) + 1 },
    (_, i) => i * step,
  );
}

export function axisTickStubs(
  options: AxisTickStubsOptions,
): ChartMark<never, never, never, never, never, never, never> {
  const size = options.size ?? AXIS_TICK_STUB_SIZE;

  return createMark<never, never, never, never, never>(({ markIndex }) => {
    const id = options.id ?? `axis-tick-stubs-${markIndex}`;
    return {
      id,
      channels: {},
      render({ scales, chart, theme }) {
        const scale = scales[options.scale];
        if (!scale) return { nodes: [] };

        const horizontal = options.side === "top" || options.side === "bottom";
        const edge = {
          top: chart.y,
          bottom: chart.y + chart.height,
          left: chart.x,
          right: chart.x + chart.width,
        }[options.side];
        const direction =
          options.side === "bottom" || options.side === "right" ? 1 : -1;
        const outer = edge + direction * size;

        const rules: SceneRule[] = scale.ticks.map((tick) => ({
          kind: "rule",
          key: `${id}:${String(tick.value)}`,
          x1: horizontal ? tick.position : edge,
          x2: horizontal ? tick.position : outer,
          y1: horizontal ? edge : tick.position,
          y2: horizontal ? outer : tick.position,
          // the library's axis paint; tanstack-charts.scss styles it like
          // the grid and axes
          style: { stroke: theme.foreground },
        }));

        return {
          nodes: [
            {
              kind: "group",
              key: id,
              className: "ts-chart__tick-stubs",
              ariaHidden: true,
              children: rules,
            } satisfies SceneGroup,
          ],
        };
      },
    };
  });
}
