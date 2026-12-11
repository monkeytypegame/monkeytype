import { createMemo, JSXElement } from "solid-js";

import {
  getNextRaceCountdown,
  getRaceCountdown,
  getResultsTimer,
} from "../../../states/tribe";
import { cn } from "../../../utils/cn";

/**
 * the countdown that matters now: to the next race of a match, to the race
 * start, else the results timer (finish, get ready)
 */
function currentTimer(resultsOnly: boolean): {
  label: string;
  value: string | undefined;
} {
  if (resultsOnly) return getResultsTimer();
  const nextRace = getNextRaceCountdown();
  if (nextRace !== undefined) return { label: "Next race in", value: nextRace };
  const raceStart = getRaceCountdown();
  if (raceStart !== undefined && raceStart !== "") {
    return { label: "Race starts in", value: raceStart };
  }
  return getResultsTimer();
}

/**
 * room countdowns as a pill, faded out while nothing counts down. `race`:
 * only the results timer, the time left to finish (the race start has its
 * own countdown by the live stats). `muted`: sub colored, while typing in
 * focus mode
 */
export function TribeTimer(props: {
  class?: string;
  race?: boolean;
  muted?: boolean;
}): JSXElement {
  // while fading out, keep the last countdown's text instead of whatever
  // timer label falls through
  const shown = createMemo<{ label: string; value: string | undefined }>(
    (previous) => {
      const timer = currentTimer(props.race === true);
      if (timer.value !== undefined) return timer;
      return previous.value === undefined ? timer : previous;
    },
    { label: "", value: undefined },
  );
  const isCounting = (): boolean =>
    currentTimer(props.race === true).value !== undefined;

  return (
    <div
      class={cn(
        "justify-self-center rounded bg-main px-4 py-2 text-bg transition-[opacity,background-color] duration-125",
        props.muted && "bg-sub",
        !isCounting() && "opacity-0",
        props.class,
      )}
      data-ui-element="tribeResultsTimer"
    >
      {shown().label}: {shown().value ?? "-"}s
    </div>
  );
}
