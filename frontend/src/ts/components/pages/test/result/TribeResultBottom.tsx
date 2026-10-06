import { JSXElement } from "solid-js";

import { getActivePage, getIsScreenshotting } from "../../../../states/core";
import { getShowResult } from "../../../../states/result";
import { isInARoom } from "../../../../states/tribe";
import { cn } from "../../../../utils/cn";
import { TribeChat } from "../../tribe/TribeChat";
import { TribeInviteLink } from "../../tribe/TribeInviteLink";
import { TribeRoomButtons } from "../../tribe/TribeRoomButtons";
import { TribeUserList } from "../../tribe/TribeUserList";

export function TribeResultBottom(): JSXElement {
  const isVisible = (): boolean => getShowResult() && isInARoom();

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
          isActive={isVisible() && getActivePage() === "test"}
        />
        <TribeRoomButtons location="result" />
        <TribeUserList />
        <TribeInviteLink class="col-span-2" />
      </div>
    </div>
  );
}
