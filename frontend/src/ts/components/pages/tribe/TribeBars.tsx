import { createMemo, For, JSXElement, Show } from "solid-js";

import {
  getEliminatedMembers,
  getRaceParticipants,
  getRacers,
  getRaceUser,
  getRoom,
  getSocketId,
  getStartingHealth,
  getWinsDotsCount,
  RaceParticipant,
} from "../../../states/tribe";
import { isSlowTimer } from "../../../test/engine/test-timer";
import {
  getProgressPercent,
  hasFailedResult,
  isResultOutOfRunning,
} from "../../../tribe/race-status";
import { getRaceTiming } from "../../../tribe/tribe-positions";
import { cn } from "../../../utils/cn";
import { Anime } from "../../common/anime";
import { DiscordAvatar } from "../../common/DiscordAvatar";
import { TribeHealthBar } from "./TribeHealthBar";
import { TribeQuickChats } from "./TribeQuickChats";
import { TribeWinsDots } from "./TribeWinsDots";

/**
 * Live progress of every race participant - on the test page and for lobby
 * spectators - then the members eliminated from the match, the latest first,
 * with their empty health bars.
 */
export function TribeBars(props: {
  class?: string;
  /** watching from the lobby: no own bar, the others' in text color */
  spectating?: boolean;
}): JSXElement {
  // own bar goes last
  const participants = (): RaceParticipant[] => {
    const self = getSocketId();
    const eliminated = getEliminatedMembers();
    const all = getRaceParticipants().filter(
      (p) => !eliminated.some((member) => member.id === p.id),
    );
    return [
      ...all.filter((p) => p.id !== self),
      ...all.filter((p) => p.id === self),
      ...eliminated,
    ];
  };

  return (
    <table class={cn("w-full border-collapse", props.class)}>
      <tbody>
        <For each={participants()}>
          {(participant) => (
            <BarRow
              participant={participant}
              spectating={props.spectating === true}
            />
          )}
        </For>
      </tbody>
    </table>
  );
}

function BarRow(props: {
  participant: RaceParticipant;
  spectating: boolean;
}): JSXElement {
  const user = () => getRoom()?.users[props.participant.id];
  const isMe = (): boolean => props.participant.id === getSocketId();
  const isFaded = (): boolean => {
    const u = user();
    if (u === undefined) return true;
    // eliminated: out of health
    if (u.health !== undefined && u.health <= 0) return true;
    return isResultOutOfRunning(u, getRacers());
  };
  // keeps the last value when the user leaves
  const percent = createMemo((previous: number) => {
    const u = user();
    const config = getRoom()?.config;
    if (u === undefined || config === undefined) return previous;
    return getProgressPercent(u, config);
  }, 0);
  const isFailed = (): boolean => {
    const u = user();
    return u !== undefined && hasFailedResult(u);
  };
  // glides from one stats update to the next, like the delta bar
  const duration = (): number =>
    isSlowTimer() ? 0 : (getRaceTiming()?.statsRate ?? 500);

  return (
    <tr
      class={cn(
        "text-sub [&>td]:transition-opacity",
        (isMe() || props.spectating) && "text-text",
        // the name cell fades its name only: quick chats stay clear
        isFaded() && "[&>td:not(:first-child)]:opacity-25",
      )}
    >
      <td class="pr-2">
        <div class="relative">
          <TribeQuickChats userId={props.participant.id} />
          <div
            class={cn(
              "flex items-center gap-1 transition-opacity",
              isFaded() && "opacity-25",
            )}
          >
            <DiscordAvatar
              discordId={getRaceUser(props.participant.id)?.discordId}
              discordAvatar={getRaceUser(props.participant.id)?.discordAvatar}
              fallbackIcon="user-circle"
              class="h-[0.91em] w-[0.91em]"
            />
            <div class="max-w-[125px] overflow-hidden text-ellipsis whitespace-nowrap">
              {props.participant.name}
            </div>
          </div>
        </div>
      </td>
      <Show when={getWinsDotsCount()}>
        {(count) => (
          <td class="px-2">
            {/* members who left lost their wins */}
            <Show when={user()?.wins !== undefined}>
              <TribeWinsDots
                wins={user()?.wins ?? 0}
                count={count()}
                class={isMe() ? "text-main" : "text-text"}
              />
            </Show>
          </td>
        )}
      </Show>
      <Show when={getStartingHealth()}>
        {(startingHealth) => (
          <td class="px-2">
            {/* members who left lost their health */}
            <Show when={user()?.health !== undefined}>
              <TribeHealthBar
                class={cn("w-16", isMe() ? "text-main" : "text-text")}
                health={user()?.health ?? 0}
                startingHealth={startingHealth()}
              />
            </Show>
          </td>
        )}
      </Show>
      <td class="w-full px-2 align-middle">
        <div class="h-1 w-full rounded bg-sub-alt">
          <Anime
            class={cn(
              "h-1 rounded bg-sub transition-colors duration-125",
              props.spectating && "bg-text",
              isMe() && "bg-main",
              isFailed() && "bg-colorful-error",
            )}
            // mounts at the current value (anime would start from 100%)
            initial={{ width: `${percent()}%` }}
            animation={{
              width: `${percent()}%`,
              duration: duration(),
              ease: "linear",
            }}
          />
        </div>
      </td>
      <td class="w-[3ch] px-2 text-right">
        {user()?.progress !== undefined
          ? Math.round(user()?.progress?.wpm ?? 0)
          : "-"}
      </td>
      <td class="w-[4ch] pl-2 text-right">
        {user()?.progress !== undefined
          ? `${Math.floor(user()?.progress?.acc ?? 0)}%`
          : "-"}
      </td>
    </tr>
  );
}
