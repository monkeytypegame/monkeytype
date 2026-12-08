import { JSXElement } from "solid-js";

import { cn } from "../../../utils/cn";
import { Balloon } from "../../common/Balloon";

/**
 * A member's match health, measured against the starting health. The fill
 * takes the text color (the row's), the error color below a quarter.
 */
export function TribeHealthBar(props: {
  health: number;
  startingHealth: number;
  class?: string;
}): JSXElement {
  const percent = (): number =>
    Math.min(100, Math.max(0, (props.health / props.startingHealth) * 100));
  const isLow = (): boolean => props.health < props.startingHealth * 0.25;

  return (
    <Balloon
      text={`${props.health} / ${props.startingHealth}`}
      class={cn("h-1 shrink-0 rounded bg-sub-alt", props.class)}
      data-ui-element="tribeHealthBar"
    >
      <div
        class={cn(
          "h-full rounded bg-current transition-[width]",
          isLow() && "bg-error",
        )}
        style={{ width: `${percent()}%` }}
      ></div>
    </Balloon>
  );
}
