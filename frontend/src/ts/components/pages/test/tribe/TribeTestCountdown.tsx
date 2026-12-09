import { JSXElement } from "solid-js";

import { outOfFocusMaxHeight } from "../../../../states/test";
import { getTestCountdown } from "../../../../states/tribe";
import { cn } from "../../../../utils/cn";

/**
 * Large countdown over the words (finish / ready timer, a matchmaking room's
 * wait for players), as tall as three lines of words.
 */
export function TribeTestCountdown(): JSXElement {
  return (
    <div
      class={cn(
        "pointer-events-none relative z-0 h-0 text-center text-[4.5rem] leading-[150px] text-main select-none",
        getTestCountdown() === undefined && "hidden",
        getTestCountdown()?.faded && "opacity-25",
      )}
      style={{
        "line-height":
          outOfFocusMaxHeight() !== undefined
            ? `${outOfFocusMaxHeight()}px`
            : undefined,
      }}
    >
      {getTestCountdown()?.text}
    </div>
  );
}
