import { JSXElement, Show } from "solid-js";

import { cn } from "../../../utils/cn";
import { Balloon } from "../../common/Balloon";
import { Fa } from "../../common/Fa";

/**
 * A member's match health, measured against the starting health. The fill
 * takes the text color (the row's), the error color below a quarter. Out of
 * health (eliminated), a skull sits on the empty bar.
 */
export function TribeHealthBar(props: {
  health: number;
  startingHealth: number;
  class?: string;
}): JSXElement {
  const percent = (): number =>
    Math.min(100, Math.max(0, (props.health / props.startingHealth) * 100));
  const isLow = (): boolean => props.health < props.startingHealth * 0.25;
  const isDead = (): boolean => props.health <= 0;

  return (
    <Balloon
      text={`${props.health} / ${props.startingHealth}`}
      class={cn("relative h-1 shrink-0 rounded bg-sub-alt", props.class)}
      data-ui-element="tribeHealthBar"
    >
      <div
        class={cn(
          "h-full rounded bg-current transition-[width]",
          isLow() && "bg-error",
        )}
        style={{ width: `${percent()}%` }}
      ></div>
      <Show when={isDead()}>
        {/* bg padding cuts the bar around it */}
        <div class="absolute top-1/2 left-1/2 -translate-1/2 bg-bg px-1 text-[0.75em] leading-none">
          <Fa icon="fa-skull" fixedWidth />
        </div>
      </Show>
    </Balloon>
  );
}
