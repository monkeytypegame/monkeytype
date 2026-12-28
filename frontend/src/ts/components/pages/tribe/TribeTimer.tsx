import { createMemo, JSXElement } from "solid-js";

import {
  getNextRaceCountdown,
  getRaceCountdown,
  getResultsTimer,
  getRoomState,
  isAwaitingResults,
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
 * as a pill with their label, in the same spot. The pill also says when the
 * room waits for a racer's result. `muted`: sub colored, while typing in focus
 * mode
 */
export function TribeTimer(props: {
  class?: string;
  muted?: boolean;
  largeFinish?: boolean;
}): JSXElement {
  const large = (): string | undefined =>
    raceStart() ?? (props.largeFinish === true ? finishCountdown() : undefined);
  // the pill's text: the countdown to the next race of a match, the wait for
  // results, else the results timer (finish, get ready). None while the large
  // number counts, nor for a label without a count (the finish timer's, set
  // before anyone finishes)
  const pill = createMemo((): string | undefined => {
    const nextRace = getNextRaceCountdown();
    if (nextRace !== undefined) return `Next race in: ${nextRace}s`;
    if (isAwaitingResults()) return "Waiting for everyone's results";
    if (large() !== undefined) return undefined;
    const { label, value } = getResultsTimer();
    return value !== undefined ? `${label}: ${value}s` : undefined;
  });
  // the last text stays while fading out: another would change the hidden
  // pill's width and shift the header's right side
  const shownPill = createMemo<string | undefined>(
    (previous) => pill() ?? previous,
  );
  // the last number stays while fading out
  const shownLarge = createMemo<string | undefined>(
    (previous) => large() ?? previous,
  );

  return (
    <div class={cn("grid items-center justify-items-end", props.class)}>
      <div
        class={cn(
          "rounded bg-main px-4 py-2 text-bg transition-[opacity,background-color] duration-125 [grid-area:1/1]",
          // leaves a phone's header room for its title
          "max-sm:max-w-[10rem] max-sm:px-2 max-sm:text-xs",
          props.muted && "bg-sub",
          pill() === undefined && "opacity-0",
        )}
        data-ui-element="tribeResultsTimer"
      >
        {shownPill()}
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
