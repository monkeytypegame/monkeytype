import { JSXElement } from "solid-js";

import { getTestCountdown } from "../../../../states/tribe";
import { cn } from "../../../../utils/cn";

/**
 * Large countdown over the words (finish / ready timer).
 * Always rendered - test-ui looks it up by the `tribeCountdown` class to sync its line height with the words.
 */
export function TribeTestCountdown(): JSXElement {
  return (
    <div
      class={cn(
        "tribeCountdown pointer-events-none relative z-0 h-0 text-center text-[4.5rem] leading-[150px] text-main select-none",
        getTestCountdown() === undefined && "hidden",
        getTestCountdown()?.faded && "opacity-25",
      )}
    >
      {getTestCountdown()?.text}
    </div>
  );
}
