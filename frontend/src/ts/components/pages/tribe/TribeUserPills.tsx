import { For, JSXElement, Show } from "solid-js";

import { showModal } from "../../../states/modals";
import {
  getRoom,
  getSocketId,
  isLeader,
  isMatchInProgress,
  setTribeUserSettingsUserId,
} from "../../../states/tribe";
import { User } from "../../../tribe/types";
import { FaSolidIcon } from "../../../types/font-awesome";
import { cn } from "../../../utils/cn";
import { Button } from "../../common/Button";
import { DiscordAvatar } from "../../common/DiscordAvatar";
import { Fa } from "../../common/Fa";

type Status = { text: string; icon: FaSolidIcon };

function userStatus(user: User): Status {
  if (user.isTyping && !user.isFinished) {
    return { text: "racing", icon: "fa-keyboard" };
  }
  // outside the match in progress (joined later or eliminated): they can
  // only watch until it ends
  const isOutOfMatch =
    isMatchInProgress() &&
    getRoom()?.match?.members.includes(user.id) === false;
  if (user.isSpectating || isOutOfMatch) {
    return { text: "spectating", icon: "fa-eye" };
  }
  // the leader waits for the others to get ready
  if (user.isLeader) return { text: "waiting", icon: "fa-clock" };
  return user.isReady
    ? { text: "ready", icon: "fa-check" }
    : { text: "not ready", icon: "fa-hourglass-half" };
}

/** the room's users, stacked, each with a status below the name */
export function TribeUserPills(props: { class?: string }): JSXElement {
  return (
    <div
      class={cn(
        "grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-2",
        props.class,
      )}
    >
      <div class="text-sub">players</div>
      <div class="grid content-start gap-2 overflow-y-auto">
        <For each={Object.values(getRoom()?.users ?? {})}>
          {(user) => <UserPill user={user} />}
        </For>
      </div>
    </div>
  );
}

function UserPill(props: { user: User }): JSXElement {
  const isMe = (): boolean => props.user.id === getSocketId();

  return (
    <div
      class={cn(
        "grid grid-cols-[auto_1fr_auto] items-center gap-x-2 text-text",
        isMe() && "text-main",
      )}
    >
      <DiscordAvatar
        discordId={props.user.discordId}
        discordAvatar={props.user.discordAvatar}
        fallbackIcon="user-circle"
        class="row-span-2 h-[1em] w-[1em] text-2xl"
      />
      <div class="truncate">
        {props.user.name}
        <Show when={props.user.isLeader}>
          <Fa icon="fa-star" class="ml-2 text-xs" />
          <span class="sr-only"> (leader)</span>
        </Show>
      </div>
      <div
        class={cn(
          "col-start-2 text-xs",
          userStatus(props.user).text === "ready" ? "text-main" : "text-sub",
        )}
      >
        <Fa icon={userStatus(props.user).icon} fixedWidth class="mr-1" />
        {userStatus(props.user).text}
      </div>
      <Show when={isLeader() && !isMe()}>
        <Button
          variant="text"
          class="col-start-3 row-span-2 row-start-1 p-0 text-xs"
          fa={{ icon: "fa-cog", fixedWidth: true }}
          aria-label={`Settings for ${props.user.name}`}
          onClick={() => {
            setTribeUserSettingsUserId(props.user.id);
            showModal("TribeUserSettings");
          }}
        />
      </Show>
    </div>
  );
}
