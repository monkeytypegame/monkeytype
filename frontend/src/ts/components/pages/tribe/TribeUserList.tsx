import { For, JSXElement, Show } from "solid-js";

import { showModal } from "../../../states/modals";
import {
  getSocketId,
  getRoom,
  isLeader,
  setTribeUserSettingsUserId,
} from "../../../states/tribe";
import { User } from "../../../tribe/types";
import { FaSolidIcon } from "../../../types/font-awesome";
import { cn } from "../../../utils/cn";
import { Button } from "../../common/Button";
import { DiscordAvatar } from "../../common/DiscordAvatar";
import { Fa } from "../../common/Fa";

export function TribeUserList(props: { class?: string }): JSXElement {
  return (
    <div class={cn("grid grid-rows-[auto_1fr]", props.class)}>
      <div class="text-sub">users</div>
      <div class="max-h-60 overflow-y-auto">
        <For each={Object.values(getRoom()?.users ?? {})}>
          {(user) => <UserRow user={user} />}
        </For>
      </div>
    </div>
  );
}

/** the icon beside a user's name, lit while it applies */
export function statusIcon(user: User): { icon: FaSolidIcon; active: boolean } {
  if (user.isTyping && !user.isFinished) {
    return { icon: "fa-keyboard", active: true };
  }
  if (user.isSpectating) return { icon: "fa-eye", active: true };
  if (user.isLeader) return { icon: "fa-star", active: true };
  return { icon: "fa-check", active: user.isReady ?? false };
}

function UserRow(props: { user: User }): JSXElement {
  const isMe = (): boolean => props.user.id === getSocketId();

  return (
    <div
      class={cn("flex items-center justify-between text-text", {
        "text-main": isMe(),
        "opacity-25": props.user.isSpectating,
      })}
    >
      <div class="flex items-center gap-[0.25em]">
        <DiscordAvatar
          discordId={undefined}
          discordAvatar={undefined}
          fallbackIcon="user-circle"
          class="h-[0.91em] w-[0.91em]"
        />
        <div>{props.user.name}</div>
        <div
          class={cn(
            "grid text-xs opacity-25 transition-opacity",
            statusIcon(props.user).active && "opacity-100",
          )}
        >
          <Fa icon={statusIcon(props.user).icon} fixedWidth />
        </div>
        <Show when={isLeader() && !isMe()}>
          <Button
            variant="text"
            class="p-0 text-xs"
            fa={{ icon: "fa-cog", fixedWidth: true }}
            onClick={() => {
              setTribeUserSettingsUserId(props.user.id);
              showModal("TribeUserSettings");
            }}
          />
        </Show>
      </div>
    </div>
  );
}
