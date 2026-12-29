import { JSXElement, onCleanup, onMount } from "solid-js";

import {
  getClientState,
  getTribeView,
  isInARoom,
  isWatchingRoom,
  resetPreloader,
} from "../../../states/tribe";
import { clearReconnectToken } from "../../../tribe/reconnect-token";
import { init } from "../../../tribe/tribe";
import tribeSocket from "../../../tribe/tribe-socket";
import { CLIENT_STATE } from "../../../tribe/types";
import { AnimeSwitch } from "../../common/anime";
import { AnimeMatch } from "../../common/anime/AnimeMatch";
import { TribeLobby } from "./TribeLobby";
import { TribeMenu } from "./TribeMenu";
import { TribePreloader } from "./TribePreloader";
import { TribeQueue } from "./TribeQueue";

/**
 * The tribe page: the preloader, the menu or the room's lobby, from the
 * client state. Opening it connects; leaving it disconnects unless in a room
 * (the room's state lives in states/tribe).
 */
export function TribePage(): JSXElement {
  onMount(() => {
    if (getClientState() === CLIENT_STATE.DISCONNECTED) {
      void init();
    }
  });
  onCleanup(() => {
    // cleaned up on the way back to the tribe page (left a room from the test
    // page, the route page not updated yet): stays connected then
    const isStillOpen =
      location.pathname.startsWith("/tribe") &&
      !location.pathname.startsWith("/tribe/admin");
    // watching a room lasts while it's on screen
    if ((!isInARoom() || isWatchingRoom()) && !isStillOpen) {
      tribeSocket.disconnect();
      // left on purpose: no skipping the line on the way back
      clearReconnectToken();
      resetPreloader();
    }
  });

  return (
    <div class="grid h-full items-center">
      <AnimeSwitch
        exitBeforeEnter
        animeProps={{
          initial: { opacity: 0 },
          animate: { opacity: 1, duration: 125 },
          exit: { opacity: 0, duration: 125 },
        }}
      >
        <AnimeMatch when={getTribeView() === "preloader"}>
          <TribePreloader />
        </AnimeMatch>
        <AnimeMatch when={getTribeView() === "queue"}>
          <TribeQueue />
        </AnimeMatch>
        <AnimeMatch when={getTribeView() === "menu"}>
          <TribeMenu />
        </AnimeMatch>
        <AnimeMatch when={getTribeView() === "lobby"}>
          <TribeLobby />
        </AnimeMatch>
      </AnimeSwitch>
    </div>
  );
}
