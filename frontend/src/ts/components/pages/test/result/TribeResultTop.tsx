import { getOrdinalNumberString } from "@monkeytype/util/numbers";
import { createMemo, For, JSXElement, Show } from "solid-js";

import {
  getMiniCrowns,
  getRaceParticipants,
  getRacePosition,
  getResultsTimer,
  getRoom,
  getSocketId,
  isInARoom,
  RaceParticipant,
} from "../../../../states/tribe";
import { isSlowTimer } from "../../../../test/engine/test-timer";
import {
  getProgressPercent,
  getResultOtherText,
  hasGoodResult,
} from "../../../../tribe/race-status";
import { isConfigInfinite } from "../../../../tribe/tribe-config";
import { MiniCrowns, User } from "../../../../tribe/types";
import { cn } from "../../../../utils/cn";
import { Anime } from "../../../common/anime";
import { Fa } from "../../../common/Fa";
import { TribeMiniChart } from "../tribe/TribeMiniChart";

/**
 * Tribe parts of the result screen (this and TribeResultBottom) are rendered
 * outside of `TestResult`, which is remounted for every result.
 */
export function TribeResultTop(props: { visible: boolean }): JSXElement {
  // finished users first, by position
  const participants = createMemo((): RaceParticipant[] =>
    [...getRaceParticipants()].sort(
      (a, b) =>
        (getRacePosition(a.id)?.position ?? Infinity) -
        (getRacePosition(b.id)?.position ?? Infinity),
    ),
  );

  return (
    <div
      class={cn(
        "content-grid full-width",
        !(props.visible && isInARoom()) && "hidden",
      )}
    >
      <Show when={participants().length > 0}>
        <div class="grid">
          <table class="w-full border-collapse">
            <thead class="text-xs text-sub">
              <tr class="[&_span]:opacity-50 [&>td]:px-2 [&>td]:text-right [&>td:first-child]:pl-0 [&>td:first-child]:text-left">
                <td></td>
                <td>
                  position
                  <br />
                  <span>points</span>
                </td>
                <td></td>
                <td>
                  wpm
                  <br />
                  <span>accuracy</span>
                </td>
                <td>
                  raw
                  <br />
                  <span>consistency</span>
                </td>
                <td>
                  characters
                  <br />
                  <span>other</span>
                </td>
                <td></td>
              </tr>
            </thead>
            <tbody>
              <For each={participants()}>
                {(participant) => (
                  <ResultRow
                    participant={participant}
                    visible={props.visible}
                  />
                )}
              </For>
            </tbody>
          </table>
          <ResultsTimer />
        </div>
      </Show>
    </div>
  );
}

function ResultsTimer(): JSXElement {
  return (
    <div
      class={cn(
        "mt-8 mb-4 justify-self-center transition-opacity duration-125",
        getResultsTimer().value === undefined && "opacity-0",
      )}
    >
      {getResultsTimer().label}: {getResultsTimer().value ?? "-"}s
    </div>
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
  visible: boolean;
}): JSXElement {
  const id = (): string => props.participant.id;
  const user = (): User | undefined => getRoom()?.users[id()];
  const isMe = (): boolean => id() === getSocketId();
  const position = () => getRacePosition(id());
  const result = () => user()?.result;
  const hasResult = (): boolean =>
    user()?.isFinished === true && result() !== undefined;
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
    const config = getRoom()?.config;
    if (u === undefined) return true;
    if (config === undefined || isConfigInfinite(config)) return false;
    return u.isFinished === true && !hasGoodResult(u);
  };
  const percent = createMemo((previous: number) => {
    const u = user();
    const config = getRoom()?.config;
    if (u === undefined || config === undefined) return previous;
    return getProgressPercent(u, config);
  }, 0);

  const wpm = (): string => {
    const r = result();
    if (hasResult() && r !== undefined) return `${r.wpm}`;
    const p = user()?.progress;
    return p !== undefined ? `${p.wpm}` : "-";
  };
  const acc = (): string => {
    const r = result();
    if (hasResult() && r !== undefined) return `${r.acc}%`;
    const p = user()?.progress;
    return p !== undefined ? `${p.acc}%` : "-";
  };
  const other = (): string => {
    const u = user();
    const config = getRoom()?.config;
    if (u === undefined) return "left";
    if (!u.isFinished || config === undefined) return "-";
    return getResultOtherText(u, config);
  };

  const statClass = "grid grid-cols-[1fr_auto] items-center";

  return (
    <tr
      class={cn(
        "text-text transition-opacity hover:opacity-100 [&>td]:px-2 [&>td]:text-right [&>td:first-child]:pl-0 [&>td:first-child]:text-left [&>td:last-child]:pr-0",
        isMe() && "text-main",
        isFaded() && "opacity-25",
      )}
    >
      <td>{props.participant.name}</td>
      <td class="w-16">
        <div class="mt-[0.4rem] block text-[1.4rem] leading-[1.4rem]">
          {position() !== undefined
            ? getOrdinalNumberString(position()?.position ?? 0)
            : "-"}
        </div>
        <div class="align-super text-[0.6rem] opacity-50">
          {position() !== undefined
            ? `+${position()?.newPoints}${position()?.newPoints === 1 ? "pt" : "pts"}`
            : "-"}
        </div>
      </td>
      <td>
        <div
          class={cn("relative w-5", !isWinner() && "invisible")}
          {...(isDominating()
            ? { "aria-label": "Dominated", "data-balloon-pos": "up" }
            : {})}
        >
          <Fa icon="fa-crown" fixedWidth />
          <Show when={isDominating()}>
            <div
              class={cn(
                "absolute top-0 left-[0.45rem] -mt-[0.7rem] size-[5px] shadow-[0_0_1rem_0.2rem_var(--text-color)]",
                isMe() && "shadow-[0_0_1rem_0.2rem_var(--main-color)]",
              )}
            ></div>
          </Show>
        </div>
      </td>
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
      <td>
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
      <td>
        <div>{hasResult() ? result()?.charStats.join("/") : "-"}</div>
        <div class="opacity-50">{other()}</div>
      </td>
      <td class="w-1/3">
        <Show
          when={hasResult() && props.visible}
          fallback={
            <div class="grid h-[75px] w-full items-center">
              <div class="h-1 w-full rounded bg-sub-alt">
                <Anime
                  class={cn("h-1 rounded bg-sub", isMe() && "bg-main")}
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
