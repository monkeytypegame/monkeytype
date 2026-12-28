import { JSXElement, Show } from "solid-js";

import { getIsScreenshotting } from "../../../../states/core";
import { getRoutePage } from "../../../../states/router";
import {
  getRoom,
  isInARoom,
  isMatchInProgress,
  isMatchmakingRoom,
} from "../../../../states/tribe";
import { isConfigInfinite } from "../../../../tribe/tribe-config";
import { cn } from "../../../../utils/cn";
import { TribeChat } from "../../tribe/TribeChat";
import { TribeInviteLink } from "../../tribe/TribeInviteLink";
import { TribeRoomButtons } from "../../tribe/TribeRoomButtons";
import { TribeUserPills } from "../../tribe/TribeUserPills";

/**
 * Tribe's part of the result screen below the result: chat, room buttons,
 * users. Hidden during a match (the next race countdown sits in the results
 * timer above), except in infinite races, which are long: chat and users
 * then, without the room buttons. A matchmaking room has none of it.
 */
export function TribeResultBottom(): JSXElement {
  const isInfinite = (): boolean => {
    const config = getRoom()?.config;
    return config !== undefined && isConfigInfinite(config);
  };
  return (
    // a matchmaking room's buttons are among the result buttons
    <Show when={isInARoom() && !isMatchmakingRoom()}>
      <Show when={!isMatchInProgress() || isInfinite()}>
        <div
          class={cn(
            "mt-8 grid gap-8 sm:grid-cols-[3fr_1fr] sm:grid-rows-[25rem_auto]",
            getIsScreenshotting() && "hidden",
          )}
        >
          {/* chat and players as in the lobby, the room buttons above */}
          <TribeChat
            class="max-sm:h-[20rem]"
            isActive={getRoutePage() === "test"}
          />
          {/* above the chat on a phone */}
          <div class="flex min-h-0 flex-col gap-8 max-sm:-order-1">
            <Show when={!isMatchInProgress()}>
              <TribeRoomButtons location="result" />
            </Show>
            <TribeUserPills class="max-sm:max-h-[15rem] sm:flex-1" />
          </div>
          <TribeInviteLink class="sm:col-span-2" />
        </div>
      </Show>
    </Show>
  );
}
