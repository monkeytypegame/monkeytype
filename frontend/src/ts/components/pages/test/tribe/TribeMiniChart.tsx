import { JSXElement, onCleanup, onMount } from "solid-js";

import {
  createMiniChart,
  destroyMiniChart,
  updateChartMaxValues,
} from "../../../../tribe/tribe-chart-controller";

/**
 * Small wpm/burst/error chart of a finished user's result.
 */
export function TribeMiniChart(props: { userId: string }): JSXElement {
  let canvas: HTMLCanvasElement | undefined;

  onMount(() => {
    if (canvas === undefined) return;
    // all mini charts share the same scale
    void createMiniChart(canvas, props.userId).then(updateChartMaxValues);
  });

  onCleanup(() => destroyMiniChart(props.userId));

  return (
    <div class="h-[75px] max-h-[75px] w-full">
      <canvas ref={(el) => (canvas = el)}></canvas>
    </div>
  );
}
