import { JSXElement } from "solid-js";

import { getTribeView } from "../../../states/tribe";
import { AnimeSwitch } from "../../common/anime";
import { AnimeMatch } from "../../common/anime/AnimeMatch";
import { TribeLobby } from "./TribeLobby";
import { TribeMenu } from "./TribeMenu";
import { TribePreloader } from "./TribePreloader";

/**
 * Renders the children of the static `.page.pageTribe` element.
 * Must stay mounted for the app's lifetime - the lobby keeps its state while other pages are active.
 */
export function TribePage(): JSXElement {
  return (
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
      <AnimeMatch when={getTribeView() === "menu"}>
        <TribeMenu />
      </AnimeMatch>
      <AnimeMatch when={getTribeView() === "lobby"}>
        <TribeLobby />
      </AnimeMatch>
    </AnimeSwitch>
  );
}
