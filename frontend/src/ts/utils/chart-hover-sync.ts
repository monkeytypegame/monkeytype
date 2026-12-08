import { ActiveElement, Chart, Plugin } from "chart.js";

const groups = new Map<Chart, string>();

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
    if (type === "mousemove" && !args.changed) return;
    const index =
      type === "mouseout" ? undefined : chart.getActiveElements()[0]?.index;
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
  };
}
