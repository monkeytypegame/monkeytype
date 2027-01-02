import { createMark } from "@tanstack/charts";
import type {
  Channel,
  ChannelAccessor,
  ChartKey,
  ChartMark,
  ChartTextMeasureOptions,
  ChartValue,
  MarkRenderContext,
  OptionScaleId,
  ResolvedScale,
  SceneGroup,
  SceneLabel,
  SceneNode,
  SceneRect,
  TextAnchor,
  VisualChannel,
} from "@tanstack/charts";

/**
 * A labelled badge (tanstack-charts S9): the TanStack half of the Chart.js
 * annotation labels, which paint a rounded box behind the text
 * (`backgroundColor`, `padding`, `borderRadius`).
 *
 * The built-in `text` mark paints glyphs only: SVG `<text>` has no background
 * box, and a stroked halo follows the glyph outlines rather than the text's
 * box. So the badge is a `createMark` that measures each label with the host's
 * own text measurer (`context.layout.measureText`, the one the scene uses for
 * its automatic margins) and emits a `rect` node behind it, sized from the
 * measured ink box plus `paddingX`/`paddingY`. Renderers that supply no measurer get the
 * monospace estimate below.
 *
 * The rows are decorative: no interaction points are emitted, so the mark
 * claims no focus or tooltip ownership. Like the built-in `text` mark it
 * publishes `layoutLabels`, so the scene's margin solver still keeps the
 * labels inside the plot.
 */
type LabelBadgeOptions<TDatum> = {
  /** Stable mark id. Defaults to a layer-derived `label-badge-<n>`. */
  id?: string;
  /** Stable identity per row. Defaults to the x value, then the row index. */
  key?: Channel<TDatum, ChartKey | null | undefined>;
  /** Horizontal position, eg. the timer-boundary label. Defaults to the index. */
  x?: Channel<TDatum, ChartValue | null | undefined>;
  /** Vertical position, bound to the chart's y scale. */
  y: Channel<TDatum, number | null | undefined>;
  /** The label text. */
  text: Channel<TDatum, string | number | null | undefined>;
  /** Horizontal alignment of the text at its position. Defaults to `middle`. */
  anchor?: VisualChannel<TDatum, TextAnchor>;
  /** Horizontal pixel offset from the position. */
  dx?: VisualChannel<TDatum, number>;
  /** Vertical pixel offset from the position. */
  dy?: VisualChannel<TDatum, number>;
  /** Label font size in pixels. Defaults to 11, the Chart.js annotation size. */
  fontSize?: number;

  /** Label font weight. Defaults to the host's. */
  fontWeight?: number;
  /** Label paint. Defaults to the theme's foreground. */
  fill?: string;
  /** Badge paint, eg. the theme sub colour. */
  background: string;
  /** Horizontal pixels between the label's ink box and the badge's edge. */
  paddingX?: number;
  /** Vertical pixels between the label's ink box and the badge's edge. */
  paddingY?: number;
  /** Badge corner radius in pixels. Defaults to 0 (square). */
  radius?: number;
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

/** Resolves a visual channel (a constant or an accessor) for one row. */
function visualValue<TDatum, TValue>(
  value: VisualChannel<TDatum, TValue> | undefined,
  datum: TDatum,
  index: number,
  data: readonly TDatum[],
  fallback: TValue,
): TValue {
  if (value === undefined) return fallback;
  if (typeof value === "function") {
    return (value as ChannelAccessor<TDatum, TValue>)(datum, {
      index,
      data,
    });
  }
  return value;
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
 * The typography the measurer's options require. The host overrides every one
 * of them with its own (the measurer merges its typography over the options),
 * so these only stand in for renderers that supply none.
 */
const measureTypography: Omit<
  ChartTextMeasureOptions,
  "fontSize" | "fontWeight" | "anchor" | "baseline"
> = {
  fontFamily: "sans-serif",
  fontStyle: "normal",
  fontStretch: "normal",
  letterSpacing: 0,
  direction: "ltr",
  fontScale: 1,
};

/** The ink box of one label, relative to the point the label is anchored at. */
type TextInkBox = { x: number; y: number; width: number; height: number };

/**
 * The estimate for renderers without a measurer: a monospace advance of 0.6em
 * per character, the ratio the site's fonts share.
 */
function estimateInkBox(
  text: string,
  fontSize: number,
  anchor: TextAnchor,
): TextInkBox {
  const width = text.length * fontSize * 0.6;
  return {
    x: anchor === "middle" ? -width / 2 : anchor === "end" ? -width : 0,
    y: -fontSize / 2,
    width,
    height: fontSize,
  };
}

/**
 * The scale id the mark's phantom type carries for a binding: the caller's
 * literal when present, else the reserved scale id - the built-in marks'
 * `OptionScaleId` semantics, so an unbound mark owns the reserved scale in
 * its type.
 */
type LabelBadgeXScaleId<
  TDatum,
  TXScaleId extends string | undefined,
  TYScaleId extends string | undefined,
> = OptionScaleId<
  LabelBadgeOptions<TDatum> & { xScale?: TXScaleId; yScale?: TYScaleId },
  "xScale",
  "x"
>;
type LabelBadgeYScaleId<
  TDatum,
  TXScaleId extends string | undefined,
  TYScaleId extends string | undefined,
> = OptionScaleId<
  LabelBadgeOptions<TDatum> & { xScale?: TXScaleId; yScale?: TYScaleId },
  "yScale",
  "y"
>;

/**
 * The label badge mark. Each row carries its text; the x and y channels place
 * it (named scales via `xScale`/`yScale`, as the built-in marks do) and the
 * badge is sized around the measured text.
 */
export function labelBadge<
  TDatum,
  const TXScaleId extends string | undefined = undefined,
  const TYScaleId extends string | undefined = undefined,
>(
  source: readonly TDatum[],
  options: LabelBadgeOptions<TDatum> & {
    xScale?: TXScaleId;
    yScale?: TYScaleId;
  },
): ChartMark<
  TDatum,
  ChartValue,
  number,
  ChartValue,
  number,
  LabelBadgeXScaleId<TDatum, TXScaleId, TYScaleId>,
  LabelBadgeYScaleId<TDatum, TXScaleId, TYScaleId>
> {
  const xScaleId = options.xScale ?? "x";
  const yScaleId = options.yScale ?? "y";
  const fontSize = options.fontSize ?? 11;
  const paddingX = options.paddingX ?? 0;
  const paddingY = options.paddingY ?? 0;
  const radius = options.radius ?? 0;

  const xValues = source.map((datum, index) =>
    channelValue(datum, index, source, options.x, (i) => i),
  );
  const yValues = source.map((datum, index) =>
    channelValue(datum, index, source, options.y, () => undefined),
  );
  const textValues = source.map((datum, index) =>
    channelValue(datum, index, source, options.text, () => undefined),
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

  return createMark<
    TDatum,
    ChartValue,
    number,
    LabelBadgeXScaleId<TDatum, TXScaleId, TYScaleId>,
    LabelBadgeYScaleId<TDatum, TXScaleId, TYScaleId>
  >(({ markIndex }) => {
    const id = options.id ?? `label-badge-${markIndex}`;

    /** One row's badge and label, or undefined for a row the mark skips. */
    const resolveRow = (
      context: MarkRenderContext,
      index: number,
    ): { badge: SceneRect; label: SceneLabel } | undefined => {
      const xValue = xValues[index];
      const yValue = yValues[index];
      const text = textValues[index];
      if (
        !isChartValue(xValue) ||
        !isFiniteNumber(yValue) ||
        text === undefined ||
        text === null
      ) {
        return undefined;
      }

      const xScale: ResolvedScale | undefined = context.scales[xScaleId];
      const yScale: ResolvedScale | undefined = context.scales[yScaleId];
      if (xScale === undefined || yScale === undefined) return undefined;

      const datum = source[index] as TDatum;
      const anchor = visualValue(
        options.anchor,
        datum,
        index,
        source,
        "middle",
      );
      const originX =
        xScale.map(xValue) + visualValue(options.dx, datum, index, source, 0);
      const originY =
        yScale.map(yValue) + visualValue(options.dy, datum, index, source, 0);
      if (!Number.isFinite(originX) || !Number.isFinite(originY)) {
        return undefined;
      }

      const ink = measureInkBox(context, String(text), fontSize, anchor);
      const key = `${id}:${String(keys[index])}`;
      return {
        badge: {
          kind: "rect",
          key: `${key}:badge`,
          x: originX + ink.x - paddingX,
          y: originY + ink.y - paddingY,
          width: ink.width + paddingX * 2,
          height: ink.height + paddingY * 2,
          ...(radius > 0 ? { radius } : {}),
          style: { fill: options.background },
        },
        label: {
          kind: "label",
          key,
          x: originX,
          y: originY,
          text: String(text),
          anchor,
          baseline: "middle",
          ...(options.fontWeight === undefined
            ? {}
            : { fontWeight: options.fontWeight }),
          style: { fill: options.fill ?? context.theme.foreground },
        },
      };
    };

    return {
      id,
      channels: {
        x: { scale: xScaleId, values: xValues.filter(isChartValue) },
        y: { scale: yScaleId, values: yValues.filter(isFiniteNumber) },
      },
      // the scene measures the labels for its automatic margins
      layoutLabels: (context) =>
        source.flatMap((_datum, index) => {
          const row = resolveRow(context, index);
          return row === undefined ? [] : [row.label];
        }),
      render: (context) => {
        const children: SceneNode[] = [];
        source.forEach((_datum, index) => {
          const row = resolveRow(context, index);
          if (row === undefined) return;
          // the badge paints under its own label
          children.push(row.badge, row.label);
        });

        return {
          nodes: [
            {
              kind: "group",
              key: id,
              className: "ts-chart__label-badge",
              ariaHidden: true,
              children,
            } satisfies SceneGroup,
          ],
        };
      },
    };
  });
}

/** The label's ink box, measured by the host's measurer when it has one. */
function measureInkBox(
  context: MarkRenderContext,
  text: string,
  fontSize: number,
  anchor: TextAnchor,
): TextInkBox {
  const measurer = context.layout?.measureText;
  if (measurer === undefined) {
    return estimateInkBox(text, fontSize, anchor);
  }
  return measurer(text, {
    ...measureTypography,
    fontSize,
    anchor,
    baseline: "middle",
  });
}
