import { createSignal, JSXElement, onCleanup, onMount, Show } from "solid-js";

import {
  getMatchmakingJoinedAt,
  getMatchmakingRaceOutcome,
  getMatchStatus,
  getRaceCountdown,
  getRaceUser,
  getRoom,
  isMatchmakingSpectating,
  isMatchmakingWaiting,
  isPracticeShown,
} from "../../../../states/tribe";
import { isTestActive, isTestFinished } from "../../../../test/engine/state";
import { cn } from "../../../../utils/cn";
import { TribeTimer } from "../../tribe/TribeTimer";

/** "a", "a and b", "a, b and c" */
function joinNames(ids: string[]): string {
  const names = ids.map((id) => getRaceUser(id)?.name ?? "?");
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function wins(ids: string[]): string {
  return ids.length === 1 ? "wins" : "win";
}

// why the server cancelled a match, by its reason code
const cancelReasons: Record<string, string> = {
  everyone_afk: "everyone was afk",
  nobody_typed: "everyone was afk",
  all_members_left: "every player left",
  all_eliminated: "everyone was eliminated",
};

function cancelText(reason: string): string {
  return cancelReasons[reason] ?? reason.replaceAll("_", " ");
}

/**
 * Health mode: how much this race's damage is multiplied, the server's rule:
 * (1 + raceMultiplier)^(race - 1), uncapped. Race 1 is 1x.
 */
function damageMultiplier(race: number): number | undefined {
  const tribeMode = getRoom()?.tribeMode;
  if (tribeMode?.mode !== "health") return undefined;
  const multiplier =
    (1 + tribeMode.config.raceMultiplier) ** Math.max(0, race - 1);
  return Math.round(multiplier * 100) / 100;
}

/** a race's damage multiplier stands out from 1.5x, warns from 2x */
function damageClass(multiplier: number | undefined): string | undefined {
  if (multiplier === undefined || multiplier < 1.5) return undefined;
  return multiplier >= 2 ? "text-error" : "text-main";
}

/** a matchmaking match of one race, once it's over */
function raceOutcomeTitle(winners: string[], cancelReason?: string): string {
  if (cancelReason !== undefined) return "Race cancelled";
  if (winners.length === 0) return "Race over";
  return `${joinNames(winners)} ${wins(winners)} the race!`;
}

function overTitle(winners: string[], cancelReason?: string): string {
  if (cancelReason !== undefined) return "Match cancelled";
  if (winners.length === 0) return "Match over";
  return `${joinNames(winners)} ${wins(winners)} the match!`;
}

/**
 * The tribe header, the sign of racing online: during a match, the race (or
 * the match's end) as a title like the lobby's room title, with its winners
 * and who is on match point; outside a match, a single race. The room's
 * countdowns on the right. Above the results table, the lobby's spectated
 * race and the race's test (`muted` while typing in focus mode: title and
 * timer in sub, the subtitle faded). A matchmaking room waiting for players
 * says so.
 */
export function TribeResultHeader(props: {
  class?: string;
  muted?: boolean;
}): JSXElement {
  return (
    <Show
      when={!isMatchmakingWaiting()}
      fallback={<MatchmakingWaitingHeader class={props.class} />}
    >
      <MatchHeader class={props.class} muted={props.muted} />
    </Show>
  );
}

/** A matchmaking room before its match: open to joins until 5s are left. */
function MatchmakingWaitingHeader(props: { class?: string }): JSXElement {
  const players = (): number => Object.keys(getRoom()?.users ?? {}).length;
  // how long the user has waited, ticking every second
  const [now, setNow] = createSignal(performance.now());
  onMount(() => {
    const interval = setInterval(() => setNow(performance.now()), 1000);
    onCleanup(() => clearInterval(interval));
  });
  const waited = (): string => {
    const joinedAt = getMatchmakingJoinedAt();
    const seconds =
      joinedAt === undefined ? 0 : Math.floor((now() - joinedAt) / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  };
  // joins close at 5s left. Says so once the race's test is shown: it
  // changes with the test, not while the practice fades out
  const isClosing = (): boolean => {
    const countdown = getRaceCountdown();
    return (
      !isPracticeShown() &&
      countdown !== undefined &&
      countdown !== "" &&
      Number(countdown) <= 5
    );
  };
  return (
    <div
      class={cn("grid grid-cols-[1fr_auto] items-center gap-8", props.class)}
      data-ui-element="tribeResultHeader"
    >
      <div class="grid">
        <div class="text-3xl text-text">
          {isClosing()
            ? "Get ready!"
            : players() >= 2
              ? "Match found"
              : "Looking for players"}
        </div>
        <div class="text-sub">
          {getRoom()?.name} · {players()}{" "}
          {players() === 1 ? "player" : "players"}
          <Show when={!isClosing()}> · waiting {waited()}</Show>
          {/* a practice ready to start */}
          <Show
            when={isPracticeShown() && !isTestActive() && !isTestFinished()}
          >
            {" "}
            · type to practice
          </Show>
        </div>
      </div>
      {/* the countdown to the race: the server holds it until 2 players */}
      <Show when={players() >= 2}>
        <div class="text-5xl text-main">{getRaceCountdown()}</div>
      </Show>
    </div>
  );
}

/** A race outside a match: the room and its players. */
function SingleRaceHeader(props: {
  class?: string;
  muted?: boolean;
}): JSXElement {
  const players = (): number => Object.keys(getRoom()?.users ?? {}).length;
  return (
    <div
      class={cn("grid grid-cols-[1fr_auto] items-center gap-8", props.class)}
      data-ui-element="tribeResultHeader"
    >
      <div class="grid">
        <div class={titleClass(props.muted)}>Single race</div>
        <div class={subtitleClass(props.muted)}>
          {getRoom()?.name} · {players()}{" "}
          {players() === 1 ? "player" : "players"}
        </div>
      </div>
      <TribeTimer muted={props.muted} />
    </div>
  );
}

function titleClass(muted: boolean | undefined): string {
  return cn(
    "text-3xl transition-colors duration-125",
    muted === true ? "text-sub" : "text-text",
  );
}

function subtitleClass(muted: boolean | undefined): string {
  return cn(
    "text-sub transition-opacity duration-125",
    muted === true && "opacity-25",
  );
}

function MatchHeader(props: { class?: string; muted?: boolean }): JSXElement {
  return (
    <Show
      when={getMatchStatus()}
      fallback={
        <Show
          when={getMatchmakingRaceOutcome()}
          fallback={
            <SingleRaceHeader class={props.class} muted={props.muted} />
          }
        >
          {(outcome) => (
            <div
              class={cn(
                "grid grid-cols-[1fr_auto] items-center gap-8",
                props.class,
              )}
              data-ui-element="tribeResultHeader"
            >
              <div class="grid">
                <div class="text-3xl text-text">
                  {raceOutcomeTitle(outcome().winners, outcome().cancelReason)}
                </div>
                <Show when={outcome().cancelReason}>
                  {(reason) => (
                    <div class="text-sub">{cancelText(reason())}</div>
                  )}
                </Show>
              </div>
              <TribeTimer muted={props.muted} />
            </div>
          )}
        </Show>
      }
    >
      {(status) => (
        <div
          class={cn(
            "grid grid-cols-[1fr_auto] items-center gap-8",
            props.class,
          )}
          data-ui-element="tribeResultHeader"
        >
          <div class="grid">
            <div class={titleClass(props.muted)}>
              <Show
                when={!status().over}
                fallback={overTitle(status().winners, status().cancelReason)}
              >
                {isMatchmakingSpectating() ? "Spectating race" : "Race"}{" "}
                {status().race}
              </Show>
            </div>
            <div class={subtitleClass(props.muted)}>
              {status().mode === "health"
                ? "health"
                : `first to ${status().firstTo}`}
              {/* over: the race that ended it */}
              <Show
                when={!status().over}
                fallback={
                  <>
                    {` · race ${status().race}`}
                    <Show when={status().cancelReason}>
                      {(reason) => ` · ${cancelText(reason())}`}
                    </Show>
                  </>
                }
              >
                <Show when={damageMultiplier(status().race) !== undefined}>
                  {" · "}
                  <span
                    class={damageClass(damageMultiplier(status().race))}
                    data-ui-element="tribeDamageMultiplier"
                  >
                    {damageMultiplier(status().race)}× damage
                  </span>
                </Show>
                <Show when={status().winners.length > 0}>
                  {" · "}
                  {joinNames(status().winners)} {wins(status().winners)} the
                  race
                </Show>
              </Show>
              <Show when={status().matchPoint.length > 0}>
                {" · "}
                <span class="text-main">
                  Match point for {joinNames(status().matchPoint)}!
                </span>
              </Show>
            </div>
          </div>
          <TribeTimer muted={props.muted} />
        </div>
      )}
    </Show>
  );
}
