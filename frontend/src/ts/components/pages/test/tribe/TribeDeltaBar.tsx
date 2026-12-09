import { JSXElement, Show } from "solid-js";

import {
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

  return (
    <Show when={isTribeDeltaBarVisible()}>
      <div class="mx-auto mt-4 grid h-1 w-1/2 grid-cols-2">
        <div class="flex justify-end overflow-hidden rounded-l bg-sub-alt">
          <Anime
            class="h-full rounded-l bg-error"
            // mounts at the current value (anime would start from 100%)
            initial={{ width: `${getTribeDelta()?.behindPercent ?? 0}%` }}
            animation={{
              width: `${getTribeDelta()?.behindPercent ?? 0}%`,
              duration: duration(),
              ease: "linear",
            }}
          />
        </div>
        <div class="flex justify-start overflow-hidden rounded-r bg-sub-alt">
          <Anime
            class="h-full rounded-r bg-main"
            initial={{ width: `${getTribeDelta()?.aheadPercent ?? 0}%` }}
            animation={{
              width: `${getTribeDelta()?.aheadPercent ?? 0}%`,
              duration: duration(),
              ease: "linear",
            }}
          />
        </div>
      </div>
    </Show>
  );
}
