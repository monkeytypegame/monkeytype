import { type ChartCurve } from "@tanstack/charts";
import { d3Curve } from "@tanstack/charts/d3/shape";
import { curveMonotoneX } from "d3-shape";

/**
 * The curve every chart line uses. Monotone-X never overshoots the data, so
 * nothing paints below the scale floor and lines at the floor keep their full
 * stroke without clipping.
 */
export function createCurve(): ChartCurve {
  return d3Curve(curveMonotoneX);
}
