import { ActiveElement, Chart, Plugin } from "chart.js";

const groups = new Map<Chart, string>();
const hoveredIndexes = new Map<Chart, number | undefined>();

function setHoveredIndex(chart: Chart, index: number | undefined): void {
  const elements: ActiveElement[] = [];
  if (index !== undefined) {
    chart.data.datasets.forEach((_, datasetIndex) => {
      const meta = chart.getDatasetMeta(datasetIndex);
      if (!chart.isDatasetVisible(datasetIndex)) return;
      const element = meta.data[index];
      if (element !== undefined) {
        elements.push({ datasetIndex, index, element });
      }
    });
  }
  const first = elements[0]?.element;
  chart.setActiveElements(elements);
  chart.tooltip?.setActiveElements(elements, {
    x: first?.x ?? 0,
    y: first?.y ?? 0,
  });
  chart.update("none");
}

// hovering a chart shows the same data index on the other charts of its group
Chart.register({
  id: "hoverSync",
  afterEvent(chart, args) {
    const group = groups.get(chart);
    if (group === undefined) return;
    const type = args.event.type;
    if (type !== "mousemove" && type !== "mouseout") return;
    // index mode here, whatever the chart's own hover mode is
    const index =
      type === "mouseout"
        ? undefined
        : chart.getElementsAtEventForMode(
            args.event as unknown as Event,
            "index",
            { intersect: false },
            false,
          )[0]?.index;
    if (hoveredIndexes.get(chart) === index) return;
    hoveredIndexes.set(chart, index);
    for (const [other, otherGroup] of groups) {
      if (other !== chart && otherGroup === group) {
        setHoveredIndex(other, index);
      }
    }
  },
} satisfies Plugin);

/**
 * Syncs the hovered data index (and tooltip) across the charts of a group.
 * Returns a function that removes the chart from its group.
 */
export function addToHoverSync(group: string, chart: Chart): () => void {
  groups.set(chart, group);
  return () => {
    groups.delete(chart);
    hoveredIndexes.delete(chart);
  };
}
