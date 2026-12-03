import { createMark } from "@tanstack/charts";
import type {
  Channel,
  ChartKey,
  ChartMark,
  ChartPoint,
  ChartValue,
  OptionScaleId,
  ResolvedScale,
  SceneGroup,
  SceneNode,
  SceneRect,
} from "@tanstack/charts";
/**
 * Vertical bars with Chart.js' continuous-scale bar layout (tanstack-charts
 * S5): for bar charts whose x axis is a continuous scale (the daily
 * activity's utc day axis), where the built-in `barY`'s width inference
 * (80% of the smallest data gap) runs bars into empty days.
 *
 * Chart.js sizes a bar to 72% (categoryPercentage 0.8 × barPercentage 0.9) of
 * the smallest distance between adjacent bar positions or adjacent axis ticks
 * (`computeMinSampleSize`): bars grow into empty space but never overlap
 * each other or outgrow the tick spacing. The width resolves per render from
 * the resolved scale, so it follows the data and the viewport like the old
 * bars.
 *
 * The geometry is scene nodes (no built-in mark lays bars out from the tick
 * spacing), so it is a `createMark`, like `error-cross`.
 *
 * Note: the filename deliberately avoids "chartjs" - vitest's module runner
 * drops the exports of a source module whose name contains it (observed with
 * vitest 4 / vite 8; the import then reads as undefined).
 */
export type ContinuousBarYOptions<TDatum> = {
  /** Stable mark id. Defaults to a layer-derived `continuous-bar-y-<n>`. */
  id?: string;
  /** Stable identity per row. Defaults to the x value, then the row index. */
  key?: Channel<TDatum, ChartKey | null | undefined>;
  /** Horizontal position, eg. the day. Defaults to the row index. */
  x?: Channel<TDatum, ChartValue | null | undefined>;
  /** The bar value, eg. the minutes typed. */
  y: Channel<TDatum, number | null | undefined>;
  /** Bar paint, eg. the theme main colour. */
  fill: string;
};

// chart.js' default barPercentage (0.9) × categoryPercentage (0.8)
const BAR_RATIO = 0.72;
// the library's single-position bar fallback (its inferBandwidth cap)
const SINGLE_BAR_WIDTH = 48;

/** Reads a channel (field name or accessor) for one row, else the fallback. The built-in marks use the same pattern with their unexported internal helpers. */
function channelValue<TDatum, TValue>(
  datum: TDatum,
  index: number,
  data: readonly TDatum[],
  channel: Channel<TDatum, TValue> | undefined,
  fallback: (index: number) => TValue,
): TValue {
  if (channel === undefined) return fallback(index);
  if (typeof channel === "function") return channel(datum, { index, data });
  return (datum as Record<PropertyKey, unknown>)[channel as string] as TValue;
}

// the built-in marks' internal value guards (not exported from the package)
function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isChartValue(value: unknown): value is ChartValue {
  return (
    isFiniteNumber(value) || typeof value === "string" || value instanceof Date
  );
}

/**
 * The chart.js bar width over a continuous scale: 72% of the smallest
 * adjacent-bar or adjacent-tick distance in the resolved scale, so bars grow
 * into empty space but never overlap or outgrow the tick spacing. A lone bar
 * (no gap to measure) falls back to the 48 px single-position cap.
 */
function barWidth(xScale: ResolvedScale, xValues: readonly unknown[]): number {
  let gap: number | undefined;
  const consider = (distance: number): void => {
    if (distance > 0 && (gap === undefined || distance < gap)) gap = distance;
  };
  const positions = xValues
    .filter(isChartValue)
    .map((value) => xScale.map(value))
    .filter((px) => Number.isFinite(px))
    .sort((a, b) => a - b);
  for (let i = 1; i < positions.length; i += 1) {
    const prev = positions[i - 1];
    const curr = positions[i];
    if (prev !== undefined && curr !== undefined) consider(curr - prev);
  }
  const tickPositions = xScale.ticks
    .map((it) => it.position)
    .sort((a, b) => a - b);
  for (let i = 1; i < tickPositions.length; i += 1) {
    const prev = tickPositions[i - 1];
    const curr = tickPositions[i];
    if (prev !== undefined && curr !== undefined) consider(curr - prev);
  }
  return gap === undefined ? SINGLE_BAR_WIDTH : gap * BAR_RATIO;
}

/** The scale id the mark's phantom type carries for a binding: the caller's literal when present, else the reserved scale id - the built-in marks' `OptionScaleId` semantics, so an unbound mark owns the reserved scale in its type. */
type ContinuousBarYXScaleId<
  TDatum,
  TXScaleId extends string | undefined,
  TYScaleId extends string | undefined,
> = OptionScaleId<
  ContinuousBarYOptions<TDatum> & { xScale?: TXScaleId; yScale?: TYScaleId },
  "xScale",
  "x"
>;
type ContinuousBarYYScaleId<
  TDatum,
  TXScaleId extends string | undefined,
  TYScaleId extends string | undefined,
> = OptionScaleId<
  ContinuousBarYOptions<TDatum> & { xScale?: TXScaleId; yScale?: TYScaleId },
  "yScale",
  "y"
>;

/**
 * The continuous-scale bar mark (chart.js' bar layout). Each row carries one value; the x channel
 * positions the row (eg. the day) on a continuous scale and the y channel
 * binds the value to the chart's count scale (named via `yScale`, as the
 * built-in marks do). One interaction point per row at the bar top, so the
 * group-x tooltip and the built-in bar behave the same.
 */
export function continuousBarY<
  TDatum,
  const TXScaleId extends string | undefined = undefined,
  const TYScaleId extends string | undefined = undefined,
>(
  source: readonly TDatum[],
  options: ContinuousBarYOptions<TDatum> & {
    xScale?: TXScaleId;
    yScale?: TYScaleId;
  },
): ChartMark<
  TDatum,
  ChartValue,
  number,
  ChartValue,
  number,
  ContinuousBarYXScaleId<TDatum, TXScaleId, TYScaleId>,
  ContinuousBarYYScaleId<TDatum, TXScaleId, TYScaleId>
> {
  const xScaleId = options.xScale ?? "x";
  const yScaleId = options.yScale ?? "y";
  const fill = options.fill;

  return createMark<
    TDatum,
    ChartValue,
    number,
    ContinuousBarYXScaleId<TDatum, TXScaleId, TYScaleId>,
    ContinuousBarYYScaleId<TDatum, TXScaleId, TYScaleId>
  >(({ markIndex }) => {
    const id = options.id ?? `continuous-bar-y-${markIndex}`;

    const xValues = source.map((datum, index) =>
      channelValue(datum, index, source, options.x, (i) => i),
    );
    const yValues = source.map((datum, index) =>
      channelValue(datum, index, source, options.y, () => undefined),
    );
    const keys = source.map((datum, index) => {
      const key = channelValue(
        datum,
        index,
        source,
        options.key,
        () => undefined,
      );
      return key ?? xValues[index] ?? index;
    });

    return {
      id,
      channels: {
        x: { scale: xScaleId, values: xValues.filter(isChartValue) },
        y: {
          scale: yScaleId,
          values: yValues.filter(isFiniteNumber),
          includeZero: true,
        },
      },
      render({ scales }) {
        const xScale: ResolvedScale | undefined = scales[xScaleId];
        const yScale: ResolvedScale | undefined = scales[yScaleId];
        if (!xScale || !yScale) return { nodes: [] };

        const width = barWidth(xScale, xValues);

        const rects: SceneRect[] = [];
        const points: ChartPoint<TDatum, ChartValue, number>[] = [];

        source.forEach((datum, index) => {
          const xValue = xValues[index];
          // an invalid row is skipped entirely, like a built-in mark
          if (!isChartValue(xValue)) return;
          const raw = yValues[index];
          const value = isFiniteNumber(raw) ? raw : 0;
          const center = xScale.map(xValue);
          const top = yScale.map(value);
          const baseline = yScale.map(0);
          if (
            !Number.isFinite(center) ||
            !Number.isFinite(top) ||
            !Number.isFinite(baseline)
          ) {
            return;
          }

          const key = `${id}:${String(keys[index])}`;
          const point: ChartPoint<TDatum, ChartValue, number> = {
            key,
            markId: id,
            group: null,
            groupLabel: id,
            datum,
            datumIndex: index,
            xValue,
            yValue: value,
            x: center,
            y: top,
            color: fill,
          };
          points.push(point);
          rects.push({
            kind: "rect",
            key,
            x: center - width / 2,
            y: Math.min(top, baseline),
            width,
            height: Math.abs(baseline - top),
            interaction: { point, affinity: "x" },
            style: { fill },
          });
        });

        const nodes: SceneNode[] = [
          {
            kind: "group",
            key: id,
            className: "ts-chart__bar ts-chart__bar-y",
            ariaHidden: true,
            children: rects,
          } satisfies SceneGroup,
        ];
        return { nodes, points };
      },
    };
  });
}
