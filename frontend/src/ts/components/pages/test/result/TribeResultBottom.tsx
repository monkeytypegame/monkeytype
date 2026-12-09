import { JSXElement, Match, Show, Switch } from "solid-js";

import { getIsScreenshotting } from "../../../../states/core";
import { getRoutePage } from "../../../../states/router";
import {
  getRoom,
  isInARoom,
  isMatchInProgress,
  isMatchmakingRoom,
} from "../../../../states/tribe";
import { joinMatchmaking, leaveRoom } from "../../../../tribe/tribe";
import { isConfigInfinite } from "../../../../tribe/tribe-config";
import { cn } from "../../../../utils/cn";
import { Button } from "../../../common/Button";
import { TribeChat } from "../../tribe/TribeChat";
import { TribeInviteLink } from "../../tribe/TribeInviteLink";
import { TribeRoomButtons } from "../../tribe/TribeRoomButtons";
import { TribeUserPills } from "../../tribe/TribeUserPills";

/**
 * Tribe's part of the result screen below the result: chat, room buttons,
 * users. Hidden during a match (the next race countdown sits in the results
 * timer above), except in infinite races, which are long: chat and users
 * then, without the room buttons. A matchmaking room has no chat and no room
 * controls: once its match is over, queue again or leave.
 */
export function TribeResultBottom(): JSXElement {
  const isInfinite = (): boolean => {
    const config = getRoom()?.config;
    return config !== undefined && isConfigInfinite(config);
  };
  return (
    <Switch>
      <Match when={isMatchmakingRoom()}>
        <Show when={!isMatchInProgress()}>
          <div
            class={cn(
              "mt-8 flex justify-center gap-2",
              getIsScreenshotting() && "hidden",
            )}
          >
            <Button
              fa={{ icon: "fa-bolt" }}
              text="Queue again"
              onClick={() => joinMatchmaking(getRoom()?.queue ?? 0)}
            />
            <Button
              fa={{ icon: "fa-door-open" }}
              text="Leave"
              onClick={leaveRoom}
            />
          </div>
        </Show>
      </Match>
      <Match when={isInARoom()}>
        <Show when={!isMatchInProgress() || isInfinite()}>
          <div
            class={cn(
              "mt-8 grid grid-cols-[3fr_1fr] gap-8",
              getIsScreenshotting() && "hidden",
            )}
          >
            {/* chat and players as in the lobby, the room buttons above */}
            <TribeChat isActive={getRoutePage() === "test"} />
            <div class="grid content-start gap-8">
              <Show when={!isMatchInProgress()}>
                <TribeRoomButtons location="result" />
              </Show>
              <TribeUserPills />
            </div>
            <TribeInviteLink class="col-span-2" />
          </div>
        </Show>
      </Match>
    </Switch>
  );
}
