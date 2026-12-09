import { JSXElement, Show } from "solid-js";

import {
  canEditRoom,
  getRoom,
  getSelf,
  isConfigSyncing,
  isLeader,
  isMatchInProgress,
  isReadyRequested,
} from "../../../states/tribe";
import { initRace, leaveRoom, readyUp } from "../../../tribe/tribe";
import tribeSocket from "../../../tribe/tribe-socket";
import { FaSolidIcon } from "../../../types/font-awesome";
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
  const isLobby = (): boolean => props.location === "lobby";
  // a spectating leader starts a race they won't type in
  const startText = (): string => {
    if (isSpectating()) {
      return isLobby() ? "Start for others" : "Next for others";
    }
    return isLobby() ? "Start test" : "Next test";
  };
  const startIcon = (): FaSolidIcon => {
    if (isSpectating()) return "fa-play";
    return isLobby() ? "fa-keyboard" : "fa-chevron-right";
  };
  const isStartEnabled = (): boolean => canEditRoom() && !isConfigSyncing();
  // the start button can be pressed, everyone but the leader is ready or
  // spectating, and someone is ready
  const canStart = (): boolean => {
    if (!isStartEnabled()) return false;
    const others = Object.values(getRoom()?.users ?? {}).filter(
      (user) => !user.isLeader,
    );
    return (
      others.some((user) => user.isReady) &&
      others.every((user) => user.isReady === true || user.isSpectating)
    );
  };
  const readyPulse = (): boolean =>
    isReadyRequested() &&
    !isReady() &&
    !isSpectating() &&
    // no readying up until the match ends
    !isMatchInProgress();
  // in the lobby: one tall row, the secondary actions as icons
  const tall = (): string | undefined => (isLobby() ? "h-[4.5em]" : undefined);
  const iconOnly = (): string | undefined =>
    isLobby() ? "h-[4.5em] w-[4.5em]" : undefined;

  return (
    <div class={cn("grid content-center gap-2", props.class)}>
      <Show
        when={isLeader()}
        fallback={
          <Button
            class={cn(tall(), readyPulse() && "animate-ring-pulse")}
            fa={{ icon: "fa-check" }}
            text="Ready"
            disabled={isSpectating() || isReady()}
            onClick={readyUp}
          />
        }
      >
        {/* a spectating leader starts the race for everyone else */}
        <Button
          class={cn(tall(), canStart() && "animate-ring-pulse")}
          fa={{ icon: startIcon() }}
          text={startText()}
          disabled={!isStartEnabled()}
          onClick={initRace}
        />
      </Show>
      <Button
        class={iconOnly()}
        fa={{ icon: "fa-eye" }}
        text={isLobby() ? undefined : "Spectate"}
        balloon={isLobby() ? { text: "Spectate", position: "down" } : undefined}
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
        class={iconOnly()}
        fa={{ icon: "fa-door-open" }}
        text={isLobby() ? undefined : "Leave room"}
        balloon={
          isLobby() ? { text: "Leave room", position: "down" } : undefined
        }
        onClick={leaveRoom}
      />
    </div>
  );
}
