import { JSXElement, Show } from "solid-js";

import { getQueue } from "../../../states/tribe";
import { Fa } from "../../common/Fa";

/** The estimated wait, rounded to what a waiting player cares about. */
export function formatQueueEta(seconds: number | undefined): string {
  if (seconds === undefined) return "estimating wait time";
  if (seconds < 60) return "less than a minute";
  const minutes = Math.round(seconds / 60);
  return minutes === 1 ? "about 1 minute" : `about ${minutes} minutes`;
}

/**
 * Waiting in the server's admission queue: the place in line and the
 * estimated wait. Joining, creating and matchmaking wait until let in.
 */
export function TribeQueue(): JSXElement {
  const place = () => {
    const queue = getQueue();
    return queue?.admitted === false ? queue : undefined;
  };
  return (
    <div class="grid grid-rows-[2rem_auto_auto_auto] justify-center justify-items-center gap-4">
      <div class="text-[2rem] text-main">
        <Fa icon="fa-hourglass-half" fixedWidth />
      </div>
      <div class="text-center">Tribe is full, you are in the queue</div>
      <Show when={place()}>
        {(p) => (
          <>
            <div class="text-center text-sub">
              position <span class="text-text">{p().position}</span> of{" "}
              <span class="text-text">{p().size}</span>
            </div>
            <div class="text-[0.75em] text-sub">
              {formatQueueEta(p().etaSeconds)}
            </div>
          </>
        )}
      </Show>
    </div>
  );
}
