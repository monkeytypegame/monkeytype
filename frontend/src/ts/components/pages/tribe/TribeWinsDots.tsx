import { For, JSXElement } from "solid-js";

import { cn } from "../../../utils/cn";

/**
 * A user's match wins: one dot per win needed, filled for each win. Filled
 * dots take the text color (the row's).
 */
export function TribeWinsDots(props: {
  wins: number;
  count: number;
  class?: string;
}): JSXElement {
  return (
    <div
      class={cn("flex items-center gap-1", props.class)}
      aria-label={`${props.wins} of ${props.count} wins`}
      data-ui-element="tribeWinsDots"
    >
      <For each={Array.from({ length: props.count }, (_, i) => i)}>
        {(i) => (
          <div
            class={cn(
              "size-2 shrink-0 rounded-full bg-sub-alt",
              i < props.wins && "bg-current",
            )}
          ></div>
        )}
      </For>
    </div>
  );
}
