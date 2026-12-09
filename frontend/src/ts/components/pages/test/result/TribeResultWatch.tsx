import { createEffect, createMemo, JSXElement, on, Show } from "solid-js";

import { getConfig } from "../../../../config/store";
import { getRoom } from "../../../../states/tribe";
import { isWatchingRace } from "../../../../tribe/race-watch";
import {
  startSpectating,
  stopSpectating,
} from "../../../../tribe/spectator-words";
import { TribeSpectatorWords } from "../../tribe/TribeSpectatorWords";

/**
 * Infinite race, own test over, others still typing: their words above the
 * result, sized like the typing test, until the last one is done.
 */
export function TribeResultWatch(): JSXElement {
  const watching = createMemo(isWatchingRace);
  createEffect(
    on(watching, (now, before) => {
      const seed = getRoom()?.seed;
      if (now && seed !== undefined) startSpectating(seed);
      else if (before === true) stopSpectating();
    }),
  );

  const isFullWidth = (): boolean =>
    getConfig.maxLineWidth === 0 || getConfig.tapeMode !== "off";

  return (
    <Show when={watching()}>
      <div
        class="content-grid mb-8 w-full justify-self-center"
        style={{
          "max-width": isFullWidth() ? "100%" : `${getConfig.maxLineWidth}ch`,
          "font-size": `${getConfig.fontSize}rem`,
        }}
      >
        <TribeSpectatorWords class="full-width" />
      </div>
    </Show>
  );
}
