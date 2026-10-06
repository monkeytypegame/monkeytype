import { JSXElement, Show } from "solid-js";

import { getRoom } from "../../../../states/tribe";
import {
  getTribeDelta,
  isTribeDeltaBarVisible,
} from "../../../../tribe/tribe-delta";
import { Anime } from "../../../common/anime";

/**
 * Wpm difference to the closest opponent - grows right when leading, left when behind.
 */
export function TribeDeltaBar(): JSXElement {
  const duration = (): number => getRoom()?.updateRate ?? 500;

  return (
    <Show when={isTribeDeltaBarVisible()}>
      <div class="mx-auto mt-4 grid h-1 w-1/2 grid-cols-2">
        <div class="flex justify-end overflow-hidden rounded-l bg-sub-alt">
          <Anime
            class="h-full rounded-l bg-error"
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
