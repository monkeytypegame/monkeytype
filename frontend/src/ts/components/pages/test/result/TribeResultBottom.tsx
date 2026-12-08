import { JSXElement, Show } from "solid-js";

import { getIsScreenshotting } from "../../../../states/core";
import { getRoutePage } from "../../../../states/router";
import { isInARoom } from "../../../../states/tribe";
import { cn } from "../../../../utils/cn";
import { TribeChat } from "../../tribe/TribeChat";
import { TribeInviteLink } from "../../tribe/TribeInviteLink";
import { TribeRoomButtons } from "../../tribe/TribeRoomButtons";
import { TribeUserList } from "../../tribe/TribeUserList";

/** Tribe's part of the result screen below the result: chat, room buttons, users. */
export function TribeResultBottom(): JSXElement {
  return (
    <Show when={isInARoom()}>
      <div
        class={cn(
          "mt-8 grid grid-cols-[3fr_1fr] grid-rows-[auto_1fr] gap-4",
          getIsScreenshotting() && "hidden",
        )}
      >
        <TribeChat class="row-span-2" isActive={getRoutePage() === "test"} />
        <TribeRoomButtons location="result" />
        <TribeUserList />
        <TribeInviteLink class="col-span-2" />
      </div>
    </Show>
  );
}
