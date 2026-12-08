import { JSXElement } from "solid-js";

import { getIsScreenshotting } from "../../../../states/core";
import { getRoutePage } from "../../../../states/router";
import { isInARoom } from "../../../../states/tribe";
import { cn } from "../../../../utils/cn";
import { TribeChat } from "../../tribe/TribeChat";
import { TribeInviteLink } from "../../tribe/TribeInviteLink";
import { TribeRoomButtons } from "../../tribe/TribeRoomButtons";
import { TribeUserList } from "../../tribe/TribeUserList";

/** `visible`: the result is shown. */
export function TribeResultBottom(props: { visible: boolean }): JSXElement {
  const isVisible = (): boolean => props.visible && isInARoom();

  return (
    <div
      class={cn(
        "content-grid full-width",
        (!isVisible() || getIsScreenshotting()) && "hidden",
      )}
    >
      <div class="mt-8 grid grid-cols-[3fr_1fr] grid-rows-[auto_1fr] gap-4">
        <TribeChat
          class="row-span-2"
          isActive={isVisible() && getRoutePage() === "test"}
        />
        <TribeRoomButtons location="result" />
        <TribeUserList />
        <TribeInviteLink class="col-span-2" />
      </div>
    </div>
  );
}
