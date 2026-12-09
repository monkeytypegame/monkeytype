import { JSXElement, Show } from "solid-js";

import {
  canEditRoom,
  getSelf,
  isConfigSyncing,
  isLeader,
} from "../../../states/tribe";
import { initRace } from "../../../tribe/tribe";
import tribeSocket from "../../../tribe/tribe-socket";
import { cn } from "../../../utils/cn";
import { Button } from "../../common/Button";

/**
 * Room controls - used in the lobby and on the result screen.
 */
export function TribeRoomButtons(props: {
  location: "lobby" | "result";
  class?: string;
}): JSXElement {
  const isSpectating = (): boolean => getSelf()?.isSpectating ?? false;
  const isReady = (): boolean => getSelf()?.isReady ?? false;

  // the lobby's main button stands out
  const mainClass = (): string | undefined =>
    props.location === "lobby" ? "py-[1.4rem]" : undefined;

  return (
    <div class={cn("grid content-center gap-2", props.class)}>
      <Show
        when={isLeader()}
        fallback={
          <Button
            class={mainClass()}
            fa={{ icon: "fa-check" }}
            text="Ready"
            disabled={isSpectating() || isReady()}
            onClick={() => tribeSocket.out.room.readyUpdate()}
          />
        }
      >
        {/* a spectating leader starts the race for everyone else */}
        <Button
          class={mainClass()}
          fa={{
            icon:
              props.location === "lobby" ? "fa-keyboard" : "fa-chevron-right",
          }}
          text={props.location === "lobby" ? "Start test" : "Next test"}
          disabled={!canEditRoom() || isConfigSyncing()}
          onClick={initRace}
        />
      </Show>
      <Button
        fa={{ icon: "fa-eye" }}
        text="Spectate"
        active={isSpectating()}
        disabled={isReady()}
        onClick={() => tribeSocket.out.room.spectatingUpdate(!isSpectating())}
      />
      <Show when={isLeader() && props.location === "result"}>
        <Button
          fa={{ icon: "fa-home" }}
          text="Back to lobby"
          disabled={!canEditRoom()}
          onClick={() => tribeSocket.out.room.backToLobby()}
        />
      </Show>
      <Button
        fa={{ icon: "fa-door-open" }}
        text="Leave room"
        onClick={() => tribeSocket.out.room.leave()}
      />
    </div>
  );
}
