import { getOrdinalNumberString } from "@monkeytype/util/numbers";
import { createEffect, createMemo, For, JSXElement, on, Show } from "solid-js";

import { getConfig } from "../../../../config/store";
import {
  getEliminatedMembers,
  getMatchPlacements,
  getMiniCrowns,
  getRaceDamage,
  getRaceParticipants,
  getRaceUser,
  getRacers,
  getRacePosition,
  getRoom,
  getSocketId,
  getStartingHealth,
  getWinsDotsCount,
  hasGainedWin,
  isInARoom,
  isMatchInProgress,
  isPracticeShown,
  RaceParticipant,
} from "../../../../states/tribe";
import { isSlowTimer } from "../../../../test/engine/test-timer";
import {
  getProgressPercent,
  getResultOtherText,
  isResultOutOfRunning,
} from "../../../../tribe/race-status";
import { updateChartMaxValues } from "../../../../tribe/tribe-chart-controller";
import { isConfigInfinite } from "../../../../tribe/tribe-config";
import { MiniCrowns, User as TribeUser } from "../../../../tribe/types";
import { cn } from "../../../../utils/cn";
import { Anime } from "../../../common/anime";
import { Fa } from "../../../common/Fa";
import { User } from "../../../common/User";
import { TribeHealthBar } from "../../tribe/TribeHealthBar";
import { TribeQuickChatHint } from "../../tribe/TribeQuickChatHint";
import { TribeQuickChats } from "../../tribe/TribeQuickChats";
import { TribeRaceHeader } from "../../tribe/TribeRaceHeader";
import { TribeWinsDots } from "../../tribe/TribeWinsDots";
import { TribeMiniChart } from "../tribe/TribeMiniChart";

/** The room's test has no end: racers are placed by how long they lasted. */
function isInfinite(): boolean {
  const config = getRoom()?.config;
  return config !== undefined && isConfigInfinite(config);
}

/** Tribe's part of the result screen above the result: the race's standings. */
export function TribeResultTop(props: {
  /** the lobby shows its own timer (and no header) */
  hideTimer?: boolean;
  class?: string;
}): JSXElement {
  // members still in the match by position, then the eliminated, the latest
  // first (this race's with their results). Mid-match by wins first; once a
  // match is over by its places
  const participants = createMemo((): RaceParticipant[] => {
    const eliminated = getEliminatedMembers();
    const placements = getMatchPlacements();
    const inMatch = isMatchInProgress() && getWinsDotsCount() !== undefined;
    const rank = (id: string): number[] => [
      placements?.[id] ?? 0,
      inMatch ? -(getRaceUser(id)?.wins ?? 0) : 0,
      getRacePosition(id)?.position ?? Infinity,
    ];
    const byRank = (a: RaceParticipant, b: RaceParticipant): number => {
      const ra = rank(a.id);
      const rb = rank(b.id);
      const i = ra.findIndex((value, index) => value !== rb[index]);
      return i === -1 ? 0 : (ra[i] ?? 0) - (rb[i] ?? 0);
    };
    const alive = getRaceParticipants()
      .filter((p) => !eliminated.some((member) => member.id === p.id))
      .sort(byRank);
    if (placements !== undefined) {
      return [...alive, ...eliminated].sort(byRank);
    }
    return [...alive, ...eliminated];
  });

  // mini charts follow the result chart's scale toggle
  createEffect(
    on(
      () => getConfig.startGraphsAtZero,
      () => void updateChartMaxValues(),
      { defer: true },
    ),
  );

  return (
    <Show
      when={isInARoom() && !isPracticeShown() && participants().length > 0}
      fallback={
        // a practice while waiting: only the wait, above the practice's result
        <Show
          when={isInARoom() && isPracticeShown() && props.hideTimer !== true}
        >
          <TribeRaceHeader class={props.class} />
        </Show>
      }
    >
      <div class={cn("grid", props.class)}>
        <Show when={props.hideTimer !== true}>
          <TribeRaceHeader class="mb-8" />
        </Show>
        <table class="w-full border-collapse">
          <thead class="text-xs text-sub">
            <tr class="[&_span]:opacity-50 [&>td]:px-2 [&>td]:text-right max-sm:[&>td]:px-1 [&>td:first-child]:pl-0 [&>td:first-child]:text-left">
              <td></td>
              <Show when={getWinsDotsCount() !== undefined}>
                <td class="text-left!">wins</td>
              </Show>
              <Show when={getStartingHealth() !== undefined}>
                <td class="text-left!">health</td>
              </Show>
              {/* mid-match the wins (or health) are the standings */}
              <Show when={!isMatchInProgress()}>
                <td>position</td>
                <td class="max-sm:hidden"></td>
              </Show>
              <Show when={isInfinite()}>
                <td>time</td>
              </Show>
              <td>
                wpm
                <br />
                <span>accuracy</span>
              </td>
              {/* a phone has room for the standings and the wpm */}
              <td class="max-sm:hidden">
                raw
                <br />
                <span>consistency</span>
              </td>
              <td class="max-sm:hidden">
                characters
                <br />
                <span>other</span>
              </td>
              <td class="max-sm:hidden"></td>
            </tr>
          </thead>
          <tbody>
            <For each={participants()}>
              {(participant) => (
                <ResultRow
                  participant={participant}
                  eliminated={
                    !getRaceParticipants().some((p) => p.id === participant.id)
                  }
                />
              )}
            </For>
          </tbody>
        </table>
        <Show when={props.hideTimer !== true}>
          <TribeQuickChatHint class="mt-4" />
        </Show>
      </div>
    </Show>
  );
}

function MiniCrown(props: {
  userId: string;
  stat: keyof MiniCrowns;
}): JSXElement {
  return (
    <Show when={getMiniCrowns()?.[props.stat].includes(props.userId)}>
      <span class="ml-1 inline-block w-0 align-super text-[0.5rem]">
        <Fa icon="fa-crown" fixedWidth />
      </span>
    </Show>
  );
}

function ResultRow(props: {
  participant: RaceParticipant;
  /** out of the match before this race: no stats, only the health */
  eliminated: boolean;
}): JSXElement {
  const id = (): string => props.participant.id;
  const user = (): TribeUser | undefined => getRaceUser(id());
  const isMe = (): boolean => id() === getSocketId();
  // no longer in the room (mid-race, or with their final results kept)
  const hasLeft = (): boolean => getRoom()?.users[id()] === undefined;
  // a finished match places by the match, not the race
  const position = () => {
    const placement = getMatchPlacements()?.[id()];
    return placement !== undefined
      ? { position: placement }
      : getRacePosition(id());
  };
  const result = () => user()?.result;
  const hasResult = (): boolean =>
    !props.eliminated && user()?.isFinished === true && result() !== undefined;
  const isWinner = (): boolean => position()?.position === 1;
  const isDominating = (): boolean => {
    const crowns = getMiniCrowns();
    if (crowns === undefined) return false;
    return (
      crowns.wpm.includes(id()) &&
      crowns.acc.includes(id()) &&
      crowns.raw.includes(id()) &&
      crowns.consistency.includes(id())
    );
  };
  const isFaded = (): boolean => {
    const u = user();
    if (u === undefined || props.eliminated) return true;
    return isResultOutOfRunning(u, getRacers());
  };
  const percent = createMemo((previous: number) => {
    const u = user();
    const config = getRoom()?.config;
    if (props.eliminated) return 0;
    if (u === undefined || config === undefined) return previous;
    return getProgressPercent(u, config);
  }, 0);

  const wpm = (): string => {
    const r = result();
    if (props.eliminated) return "-";
    if (hasResult() && r !== undefined) return `${r.wpm}`;
    const p = user()?.progress;
    // rounded like submitted results
    return p !== undefined ? `${Math.round(p.wpm)}` : "-";
  };
  const acc = (): string => {
    const r = result();
    if (props.eliminated) return "-";
    if (hasResult() && r !== undefined) return `${r.acc}%`;
    const p = user()?.progress;
    return p !== undefined ? `${Math.floor(p.acc)}%` : "-";
  };
  const other = (): string => {
    const u = user();
    const config = getRoom()?.config;
    if (u === undefined) return "-";
    if (props.eliminated) return "eliminated";
    if (!u.isFinished || config === undefined) return "-";
    return getResultOtherText(u, config);
  };

  const duration = (): string => {
    const r = result();
    return hasResult() && r !== undefined
      ? `${Math.round(r.testDuration)}s`
      : "-";
  };

  const statClass = "grid grid-cols-[1fr_auto] items-center";

  return (
    <tr
      class={cn(
        "group text-text [&>td]:px-2 [&>td]:text-right [&>td]:transition-opacity max-sm:[&>td]:px-1 [&>td:first-child]:pl-0 [&>td:first-child]:text-left [&>td:last-child]:pr-0",
        isMe() && "text-main",
        // the name cell fades its name only: quick chats stay clear
        isFaded() &&
          "hover:[&>td]:opacity-100 [&>td:not(:first-child)]:opacity-25",
      )}
    >
      <td>
        <div class="relative">
          <TribeQuickChats userId={id()} />
          <div
            class={cn(
              "flex items-center gap-2 transition-opacity max-sm:max-w-[7rem]",
              isFaded() && "opacity-25 group-hover:opacity-100",
            )}
          >
            {/* tribe sends no xp; a guest has no discord avatar: the fallback icon */}
            <User
              class="min-w-0 justify-start max-sm:[&>div:last-child]:max-w-full max-sm:[&>div:last-child]:truncate"
              avatarFallback="user-circle"
              user={{
                uid: id(),
                name: props.participant.name,
                discordId: user()?.discordId,
                discordAvatar: user()?.discordAvatar,
                xp: 0,
              }}
            />
            <Show when={hasLeft()}>
              <span
                class="text-sub"
                data-ui-element="tribeResultLeft"
                aria-label="Left the room"
                data-balloon-pos="up"
              >
                <Fa icon="fa-plug" />
              </span>
            </Show>
          </div>
        </div>
      </td>
      <Show when={getWinsDotsCount()}>
        {(count) => (
          <td>
            {/* members who left lost their wins */}
            <Show when={user()?.wins !== undefined}>
              <div class="flex items-center gap-2">
                <TribeWinsDots
                  class="justify-start"
                  wins={user()?.wins ?? 0}
                  count={count()}
                />
                {/* this race's win, fixed width so the dots line up */}
                <div class="w-[2ch] text-left text-xs">
                  {hasGainedWin(id()) ? "+1" : ""}
                </div>
              </div>
            </Show>
          </td>
        )}
      </Show>
      <Show when={getStartingHealth()}>
        {(startingHealth) => (
          <td>
            {/* members who left lost their health */}
            <Show when={user()?.health !== undefined}>
              <div class="flex items-center gap-2 max-sm:gap-1">
                <TribeHealthBar
                  class="w-24 max-sm:w-12"
                  health={user()?.health ?? 0}
                  startingHealth={startingHealth()}
                />
                {/* this race's damage, fixed width so the bars line up */}
                <div class="w-[5ch] text-left text-xs">
                  {getRaceDamage(id()) > 0 ? `−${getRaceDamage(id())}` : ""}
                </div>
              </div>
            </Show>
          </td>
        )}
      </Show>
      <Show when={!isMatchInProgress()}>
        <td class="w-16 max-sm:w-auto">
          <div class="block text-[1.4rem] leading-[1.4rem]">
            {position() !== undefined
              ? getOrdinalNumberString(position()?.position ?? 0)
              : "-"}
          </div>
        </td>
        <td class="max-sm:hidden">
          <div
            class={cn("relative w-5", !isWinner() && "invisible")}
            {...(isDominating()
              ? { "aria-label": "Dominated", "data-balloon-pos": "up" }
              : {})}
          >
            <Show when={isDominating()}>
              <div
                class={cn(
                  "absolute top-1/2 left-1/2 size-[5px] -translate-1/2 shadow-[0_0_1rem_0.2rem_var(--text-color)]",
                  isMe() && "shadow-[0_0_1rem_0.2rem_var(--main-color)]",
                )}
              ></div>
            </Show>
            {/* positioned, so it paints over the glow */}
            <Fa icon="fa-crown" fixedWidth class="relative" />
          </div>
        </td>
      </Show>
      {/* infinite races are placed by how long each racer lasted */}
      <Show when={isInfinite()}>
        <td>{duration()}</td>
      </Show>
      <td>
        <div class={statClass}>
          <span>{wpm()}</span>
          <MiniCrown userId={id()} stat="wpm" />
        </div>
        <div class={statClass}>
          <span class="opacity-50">{acc()}</span>
          <MiniCrown userId={id()} stat="acc" />
        </div>
      </td>
      <td class="max-sm:hidden">
        <div class={statClass}>
          <span>{hasResult() ? result()?.raw : "-"}</span>
          <MiniCrown userId={id()} stat="raw" />
        </div>
        <div class={statClass}>
          <span class="opacity-50">
            {hasResult() ? `${result()?.consistency}%` : "-"}
          </span>
          <MiniCrown userId={id()} stat="consistency" />
        </div>
      </td>
      <td class="max-sm:hidden">
        <div>{hasResult() ? result()?.charStats.join("/") : "-"}</div>
        <div class="opacity-50">{other()}</div>
      </td>
      <td class="w-1/3 max-sm:hidden">
        <Show
          when={hasResult()}
          fallback={
            <div class="grid h-[75px] w-full items-center">
              <div class="h-1 w-full rounded bg-sub-alt">
                <Anime
                  class={cn("h-1 rounded bg-sub", isMe() && "bg-main")}
                  // mounts at the current value (anime would start from 100%)
                  initial={{ width: `${percent()}%` }}
                  animation={{
                    width: `${percent()}%`,
                    duration: isSlowTimer() ? 0 : 1000,
                    ease: "linear",
                  }}
                />
              </div>
            </div>
          }
        >
          <TribeMiniChart userId={id()} />
        </Show>
      </td>
    </tr>
  );
}
