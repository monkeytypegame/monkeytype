import { JSXElement, Show } from "solid-js";

import { getIsScreenshotting } from "../../../../states/core";
import { getRoutePage } from "../../../../states/router";
import { isInARoom, isMatchInProgress } from "../../../../states/tribe";
import { cn } from "../../../../utils/cn";
import { TribeChat } from "../../tribe/TribeChat";
import { TribeInviteLink } from "../../tribe/TribeInviteLink";
import { TribeRoomButtons } from "../../tribe/TribeRoomButtons";
import { TribeUserPills } from "../../tribe/TribeUserPills";

/**
 * Tribe's part of the result screen below the result: chat, room buttons,
 * users. Hidden during a match: the next race countdown sits in the results
 * timer above.
 */
export function TribeResultBottom(): JSXElement {
  return (
    <Show when={isInARoom()}>
      {/* during a match, only the timer above (next race countdown) */}
      <Show when={!isMatchInProgress()}>
        <div
          class={cn(
            "mt-8 grid grid-cols-[3fr_1fr] gap-8",
            getIsScreenshotting() && "hidden",
          )}
        >
          {/* chat and players as in the lobby, the room buttons above */}
          <TribeChat isActive={getRoutePage() === "test"} />
          <div class="grid content-start gap-8">
            <TribeRoomButtons location="result" />
            <TribeUserPills />
          </div>
          <TribeInviteLink class="col-span-2" />
        </div>
      </Show>
    </Show>
  );
}
