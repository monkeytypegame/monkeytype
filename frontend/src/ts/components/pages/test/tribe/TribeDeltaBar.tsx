import { createMemo, JSXElement, Show } from "solid-js";

import {
  getDeltaBarSteps,
  getTribeDelta,
  isTribeDeltaBarVisible,
} from "../../../../tribe/tribe-delta";
import { getRaceTiming } from "../../../../tribe/tribe-positions";
import { Anime } from "../../../common/anime";

/**
 * Wpm difference to the closest opponent - grows right when leading, left when behind.
 */
export function TribeDeltaBar(): JSXElement {
  const duration = (): number => getRaceTiming()?.statsRate ?? 500;
  const target = () => ({
    aheadPercent: getTribeDelta()?.aheadPercent ?? 0,
    behindPercent: getTribeDelta()?.behindPercent ?? 0,
  });
  // each half's move from the last delta to this one
  const steps = createMemo(
    (previous: {
      shown: ReturnType<typeof target>;
      steps?: ReturnType<typeof getDeltaBarSteps>;
    }) => {
      const next = target();
      return {
        shown: next,
        steps: getDeltaBarSteps(previous.shown, next, duration()),
      };
    },
    { shown: target() },
  );

  return (
    <Show when={isTribeDeltaBarVisible()}>
      <div class="mx-auto mt-4 grid h-1 w-1/2 grid-cols-2">
        <div class="flex justify-end overflow-hidden rounded-l bg-sub-alt">
          <Anime
            class="h-full rounded-l bg-error"
            // mounts at the current value (anime would start from 100%)
            initial={{ width: `${target().behindPercent}%` }}
            animation={{
              width: `${steps().steps?.behind.width ?? target().behindPercent}%`,
              duration: steps().steps?.behind.duration ?? 0,
              delay: steps().steps?.behind.delay ?? 0,
              ease: "linear",
            }}
          />
        </div>
        <div class="flex justify-start overflow-hidden rounded-r bg-sub-alt">
          <Anime
            class="h-full rounded-r bg-main"
            initial={{ width: `${target().aheadPercent}%` }}
            animation={{
              width: `${steps().steps?.ahead.width ?? target().aheadPercent}%`,
              duration: steps().steps?.ahead.duration ?? 0,
              delay: steps().steps?.ahead.delay ?? 0,
              ease: "linear",
            }}
          />
        </div>
      </div>
    </Show>
  );
}
