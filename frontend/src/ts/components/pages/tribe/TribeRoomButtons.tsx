import { JSXElement, Show } from "solid-js";

import {
  canEditRoom,
  getAutoReady,
  getRoomState,
  getSelf,
  isConfigSyncing,
  isLeader,
  setAutoReady,
} from "../../../states/tribe";
import { initRace } from "../../../tribe/tribe";
import tribeSocket from "../../../tribe/tribe-socket";
import { ROOM_STATE } from "../../../tribe/types";
import { cn } from "../../../utils/cn";
import { Button } from "../../common/Button";

function toggleAutoReady(): void {
  setAutoReady(!getAutoReady());
  const state = getRoomState();
  if (
    getAutoReady() &&
    (state === ROOM_STATE.LOBBY ||
      state === ROOM_STATE.SHOWING_RESULTS ||
      state === ROOM_STATE.READY_TO_CONTINUE) &&
    getSelf()?.isReady !== true
  ) {
    tribeSocket.out.room.readyUpdate();
  }
}

/**
 * Room controls - used in the lobby and on the result screen.
 */
export function TribeRoomButtons(props: {
  location: "lobby" | "result";
  class?: string;
}): JSXElement {
  const isSpectating = (): boolean => getSelf()?.isSpectating ?? false;
  const isReady = (): boolean => getSelf()?.isReady ?? false;

  return (
    <div class={cn("grid content-center gap-2", props.class)}>
      <Show
        when={isLeader()}
        fallback={
          <>
            <div class="grid grid-cols-[1fr_auto] gap-2">
              <Button
                fa={{ icon: "fa-check" }}
                text="Ready"
                disabled={isSpectating() || isReady()}
                onClick={() => tribeSocket.out.room.readyUpdate()}
              />
              <Button
                fa={{ icon: "fa-magic", fixedWidth: true }}
                active={getAutoReady()}
                disabled={isSpectating()}
                balloon={{ text: "Auto ready", position: "left" }}
                onClick={toggleAutoReady}
              />
            </div>
            <Button
              fa={{ icon: "fa-eye" }}
              text="Spectate"
              active={isSpectating()}
              disabled={isReady()}
              onClick={() =>
                tribeSocket.out.room.spectatingUpdate(!isSpectating())
              }
            />
          </>
        }
      >
        <Button
          class={cn(props.location === "lobby" && "py-[1.4rem]")}
          fa={{
            icon:
              props.location === "lobby" ? "fa-keyboard" : "fa-chevron-right",
          }}
          text={props.location === "lobby" ? "Start test" : "Next test"}
          disabled={!canEditRoom() || isConfigSyncing()}
          onClick={initRace}
        />
        <Show when={props.location === "result"}>
          <Button
            fa={{ icon: "fa-home" }}
            text="Back to lobby"
            disabled={!canEditRoom()}
            onClick={() => tribeSocket.out.room.backToLobby()}
          />
        </Show>
      </Show>
      <Button
        fa={{ icon: "fa-door-open" }}
        text="Leave room"
        onClick={() => tribeSocket.out.room.leave()}
      />
    </div>
  );
}
