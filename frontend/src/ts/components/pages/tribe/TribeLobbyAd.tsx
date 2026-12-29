import { JSXElement, onCleanup, onMount, Show } from "solid-js";

import { getConfig } from "../../../config/store";
import { reinstateAds } from "../../../integrations/ads";
import { getVisiblePage } from "../../../states/router";
import { Advertisement } from "../../common/Advertisement";

/** The lobby's ad, with every ad setting but "off". */
export function TribeLobbyAd(): JSXElement {
  return (
    <Show when={getConfig.ads !== "off"}>
      <LobbyAdSlot />
    </Show>
  );
}

function LobbyAdSlot(): JSXElement {
  let container: HTMLDivElement | undefined;

  onMount(() => {
    // the page is only just opening: that places the ads (app-router)
    if (getVisiblePage() !== "tribe" || container === undefined) return;
    // from the menu the page stays the same, so nothing else fills the slot.
    // It has a size once the menu has faded out and the lobby is in its place
    const observer = new ResizeObserver(([entry]) => {
      if (entry === undefined || entry.contentRect.height === 0) return;
      observer.disconnect();
      void reinstateAds();
    });
    observer.observe(container);
    onCleanup(() => observer.disconnect());
  });

  return (
    <div ref={(el) => (container = el)} class="grid">
      <Advertisement id="ad-tribe-1" visible={["result", "on", "sellout"]} />
    </div>
  );
}
