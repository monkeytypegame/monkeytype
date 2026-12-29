import { createSignal, JSXElement, Show } from "solid-js";

import { getRoomStatus } from "../../../tribe/public-rooms";
import { AdminRoom, searchPlayers } from "../../../tribe/tribe-admin";
import { Button } from "../../common/Button";
import { PlayerActions, TribeAdminPlayers } from "./TribeAdminPlayers";

/** A room's row; its players open under it. */
export function TribeAdminRoom(
  props: PlayerActions & {
    room: AdminRoom;
    /** the page's search: a room found by a player's name is open */
    search: string;
    /** the server's clock */
    now: number;
    onWatch: () => void;
    onClose: () => void;
  },
): JSXElement {
  const [isOpened, setIsOpened] = createSignal(false);
  const isFoundByPlayer = (): boolean =>
    props.search.trim() !== "" &&
    searchPlayers(props.room.players, props.search).length > 0;
  const isOpen = (): boolean => isOpened() || isFoundByPlayer();

  const details = (): string =>
    [
      props.room.id,
      props.room.type === "mm"
        ? "matchmaking"
        : props.room.isPrivate
          ? "private"
          : "public",
      getRoomStatus(props.room.state),
    ].join(" · ");

  return (
    <div class="rounded odd:bg-sub-alt" data-ui-element="tribeAdminRoom">
      <div class="flex flex-wrap items-center gap-x-4 px-4 py-2">
        {/* the room's code is hex, so it doubles as its color */}
        <div
          class="size-4 shrink-0 rounded-full border-2 border-bg"
          style={{ "background-color": `#${props.room.id}` }}
        ></div>
        <div class="min-w-32 grow">
          <div class="wrap-anywhere text-text">{props.room.name}</div>
          <div class="text-xs text-sub">{details()}</div>
        </div>
        <div class="flex text-xs">
          <Button
            variant="text"
            text={`${props.room.players.length} ${props.room.players.length === 1 ? "player" : "players"}`}
            fa={{ icon: isOpen() ? "fa-chevron-up" : "fa-chevron-down" }}
            onClick={() => setIsOpened(!isOpened())}
          />
          <Button variant="text" text="watch" onClick={props.onWatch} />
          <Button variant="text" text="close room" onClick={props.onClose} />
        </div>
      </div>
      <Show when={isOpen()}>
        <div class="pb-2 pl-8">
          <TribeAdminPlayers
            players={props.room.players}
            now={props.now}
            onKick={props.onKick}
          />
        </div>
      </Show>
    </div>
  );
}
