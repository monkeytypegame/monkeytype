import { createMemo, JSXElement } from "solid-js";

import {
  getNextRaceCountdown,
  getRaceCountdown,
  getResultsTimer,
  getRoomState,
} from "../../../states/tribe";
import { ROOM_STATE } from "../../../tribe/types";
import { cn } from "../../../utils/cn";

/** the race start's countdown, unless the next race of a match counts */
function raceStart(): string | undefined {
  if (getNextRaceCountdown() !== undefined) return undefined;
  const countdown = getRaceCountdown();
  return countdown === "" ? undefined : countdown;
}

/** the time left for everyone to finish, once someone has */
function finishCountdown(): string | undefined {
  if (getRoomState() !== ROOM_STATE.RACE_ONE_FINISHED) return undefined;
  return getResultsTimer().value;
}

/**
 * room countdowns, faded out while nothing counts down: the race start (and,
 * with `largeFinish`, the time left to finish) as a large number, the others
 * as a pill with their label, in the same spot. `muted`: sub colored, while
 * typing in focus mode
 */
export function TribeTimer(props: {
  class?: string;
  muted?: boolean;
  largeFinish?: boolean;
}): JSXElement {
  const large = (): string | undefined =>
    raceStart() ?? (props.largeFinish === true ? finishCountdown() : undefined);
  // the pill's countdown: to the next race of a match, else the results
  // timer (finish, get ready). None while the large number counts
  const currentTimer = (): { label: string; value: string | undefined } => {
    const nextRace = getNextRaceCountdown();
    if (nextRace !== undefined) {
      return { label: "Next race in", value: nextRace };
    }
    if (large() !== undefined) return { label: "", value: undefined };
    return getResultsTimer();
  };
  // while fading out, keep the last countdown's text instead of whatever
  // timer label falls through
  const shown = createMemo<{ label: string; value: string | undefined }>(
    (previous) => {
      const timer = currentTimer();
      // a label without a count (the finish timer's, set before anyone
      // finishes) would widen the hidden pill and shift the header's right side
      return timer.value !== undefined ? timer : previous;
    },
    { label: "", value: undefined },
  );
  const isCounting = (): boolean => currentTimer().value !== undefined;
  // the last number stays while fading out
  const shownLarge = createMemo<string | undefined>(
    (previous) => large() ?? previous,
  );

  return (
    <div class={cn("grid items-center justify-items-end", props.class)}>
      <div
        class={cn(
          "rounded bg-main px-4 py-2 text-bg transition-[opacity,background-color] duration-125 [grid-area:1/1]",
          props.muted && "bg-sub",
          !isCounting() && "opacity-0",
        )}
        data-ui-element="tribeResultsTimer"
      >
        {shown().label}: {shown().value ?? "-"}s
      </div>
      <div
        class={cn(
          "text-5xl text-main transition-[opacity,color] duration-125 [grid-area:1/1]",
          props.muted && "text-sub",
          large() === undefined && "opacity-0",
        )}
        data-ui-element="tribeLargeCountdown"
      >
        {shownLarge()}
      </div>
    </div>
  );
}
