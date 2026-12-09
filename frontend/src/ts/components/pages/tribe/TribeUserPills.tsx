import { For, JSXElement, Show } from "solid-js";

import { showModal } from "../../../states/modals";
import {
  getRoom,
  getSocketId,
  isLeader,
  setTribeUserSettingsUserId,
} from "../../../states/tribe";
import { User } from "../../../tribe/types";
import { cn } from "../../../utils/cn";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";
import { statusIcon } from "./TribeUserList";

/** the room's users as pills, stacked */
export function TribeUserPills(props: { class?: string }): JSXElement {
  return (
    <div class={cn("grid content-start gap-2", props.class)}>
      <div class="text-sub">players</div>
      <For each={Object.values(getRoom()?.users ?? {})}>
        {(user) => <UserPill user={user} />}
      </For>
    </div>
  );
}

function UserPill(props: { user: User }): JSXElement {
  const isMe = (): boolean => props.user.id === getSocketId();

  return (
    <div
      class={cn(
        "flex items-center gap-2 rounded-full bg-sub-alt px-4 py-2 text-text",
        {
          "text-main": isMe(),
          "opacity-50": props.user.isSpectating,
        },
      )}
    >
      <Fa icon="fa-user-circle" />
      <div class="truncate">{props.user.name}</div>
      <Fa
        icon={statusIcon(props.user).icon}
        fixedWidth
        class={cn(
          "text-xs",
          statusIcon(props.user).active ? "text-main" : "text-sub",
        )}
      />
      <Show when={isLeader() && !isMe()}>
        <Button
          variant="text"
          class="ml-auto p-0 text-xs"
          fa={{ icon: "fa-cog", fixedWidth: true }}
          onClick={() => {
            setTribeUserSettingsUserId(props.user.id);
            showModal("TribeUserSettings");
          }}
        />
      </Show>
    </div>
  );
}
