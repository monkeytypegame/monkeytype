import { JSXElement } from "solid-js";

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
function currentTimer(): { label: string; value: string | undefined } {
  const nextRace = getNextRaceCountdown();
  if (nextRace !== undefined) return { label: "Next race in", value: nextRace };
  const raceStart = getRaceCountdown();
  if (raceStart !== undefined && raceStart !== "") {
    return { label: "Race starts in", value: raceStart };
  }
  return getResultsTimer();
}

/** room countdowns as a pill, faded out while nothing counts down */
export function TribeTimer(props: { class?: string }): JSXElement {
  return (
    <div
      class={cn(
        "justify-self-center rounded bg-main px-4 py-2 text-bg transition-opacity duration-125",
        currentTimer().value === undefined && "opacity-0",
        props.class,
      )}
      data-ui-element="tribeResultsTimer"
    >
      {currentTimer().label}: {currentTimer().value ?? "-"}s
    </div>
  );
}
