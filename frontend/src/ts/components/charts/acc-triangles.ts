import { createMark } from "@tanstack/charts";
import type {
  Channel,
  ChartKey,
  ChartMark,
  ChartPoint,
  ChartValue,
  OptionScaleId,
  ResolvedScale,
  SceneArea,
  SceneGroup,
  SceneNode,
  SceneStyle,
} from "@tanstack/charts";
/**
 * A filled triangle accuracy marker (tanstack-charts S8): the TanStack half
 * of the Chart.js `pointStyle: "triangle"` accuracy datasets, currently the
 * account history chart's acc series.
 *
 * The built-in `dot` only paints circles, so the triangles are a `createMark`
 * of one scene area per row (the hexagon mark's geometry), with one
 * interaction point per row; the vertices sit at 0/120/240° clockwise from
 * the top at a constant pixel radius, like Chart.js's `pointRadius`.
 *
 * The geometry is scene nodes rather than a composition of ordinary marks
 * (no built-in mark draws filled polygons), so it is a `createMark`, not a
 * `compositeMark`.
 */
export type AccTrianglesOptions<TDatum> = {
  /** Stable mark id. Defaults to a mark-index-derived `acc-triangles-<n>`. */
  id?: string;
  /** Stable identity per row. Defaults to the x value, then the row index. */
  key?: Channel<TDatum, ChartKey | null | undefined>;
  /** Position on the (reversed) x scale: the result's index. Defaults to the row index. */
  x?: Channel<TDatum, ChartValue | null | undefined>;
  /** Accuracy, percent. */
  y: Channel<TDatum, number | null | undefined>;
  /** Triangle fill, eg. the theme sub colour blended with the background. */
  color: string;
  /**
   * Vertex radius in pixels, centre to vertex. Defaults to 3.5, the Chart.js
   * acc dataset `pointRadius`.
   */
  size?: number;
};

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
 * The scale id the mark's phantom type carries for a binding: the caller's
 * literal when present, else the reserved scale id - the built-in marks'
 * `OptionScaleId` semantics, so an unbound mark owns the reserved scale in
 * its type.
 */
type AccTrianglesXScaleId<
  TDatum,
  TXScaleId extends string | undefined,
  TYScaleId extends string | undefined,
> = OptionScaleId<
  AccTrianglesOptions<TDatum> & { xScale?: TXScaleId; yScale?: TYScaleId },
  "xScale",
  "x"
>;
type AccTrianglesYScaleId<
  TDatum,
  TXScaleId extends string | undefined,
  TYScaleId extends string | undefined,
> = OptionScaleId<
  AccTrianglesOptions<TDatum> & { xScale?: TXScaleId; yScale?: TYScaleId },
  "yScale",
  "y"
>;

/**
 * The accuracy triangles mark. Each row carries one accuracy percent; the x
 * channel positions the row (eg. the result's index on a reversed scale) and
 * the y channel binds the percent to the chart's accuracy scale (named via
 * `yScale`, as the built-in marks do).
 */
export function accTriangles<
  TDatum,
  const TXScaleId extends string | undefined = undefined,
  const TYScaleId extends string | undefined = undefined,
>(
  source: readonly TDatum[],
  options: AccTrianglesOptions<TDatum> & {
    xScale?: TXScaleId;
    yScale?: TYScaleId;
  },
): ChartMark<
  TDatum,
  ChartValue,
  number,
  ChartValue,
  number,
  AccTrianglesXScaleId<TDatum, TXScaleId, TYScaleId>,
  AccTrianglesYScaleId<TDatum, TXScaleId, TYScaleId>
> {
  const xScaleId = options.xScale ?? "x";
  const yScaleId = options.yScale ?? "y";
  const color = options.color;
  const size = options.size ?? 3.5;
  const style: SceneStyle = { fill: color };

  return createMark<
    TDatum,
    ChartValue,
    number,
    AccTrianglesXScaleId<TDatum, TXScaleId, TYScaleId>,
    AccTrianglesYScaleId<TDatum, TXScaleId, TYScaleId>
  >(({ markIndex }) => {
    const id = options.id ?? `acc-triangles-${markIndex}`;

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
        y: { scale: yScaleId, values: yValues.filter(isFiniteNumber) },
      },
      render({ scales }) {
        const xScale: ResolvedScale | undefined = scales[xScaleId];
        const yScale: ResolvedScale | undefined = scales[yScaleId];
        if (!xScale || !yScale) return { nodes: [] };

        const areas: SceneArea[] = [];
        const points: ChartPoint<TDatum, ChartValue, number>[] = [];

        source.forEach((datum, index) => {
          const xValue = xValues[index];
          // an invalid row is skipped entirely, like a built-in mark
          if (!isChartValue(xValue)) return;
          const raw = yValues[index];
          const value = isFiniteNumber(raw) ? raw : 0;
          const x = xScale.map(xValue);
          const y = yScale.map(value);
          if (!Number.isFinite(x) || !Number.isFinite(y)) return;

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
            x,
            y,
            color,
          };
          points.push(point);
          // the Chart.js "triangle" vertices: 0/120/240° clockwise from the top
          areas.push({
            kind: "area",
            key,
            points: [
              [x, y - size],
              [
                x + Math.sin((2 * Math.PI) / 3) * size,
                y - Math.cos((2 * Math.PI) / 3) * size,
              ],
              [
                x + Math.sin((4 * Math.PI) / 3) * size,
                y - Math.cos((4 * Math.PI) / 3) * size,
              ],
            ],
            interaction: { point },
            style,
          });
        });

        const nodes: SceneNode[] = [
          {
            kind: "group",
            key: id,
            className: "ts-chart__acc-triangles",
            ariaHidden: true,
            children: areas,
          } satisfies SceneGroup,
        ];
        return { nodes, points };
      },
    };
  });
}
