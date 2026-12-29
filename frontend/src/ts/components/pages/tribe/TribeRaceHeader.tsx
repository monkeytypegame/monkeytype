import {
  createSignal,
  JSXElement,
  Match,
  onCleanup,
  onMount,
  Show,
  Switch,
} from "solid-js";

import type { MatchStatus } from "../../../states/tribe";

import { isAuthenticated } from "../../../auth/state";
import { getConfig } from "../../../config/store";
import {
  getMatchmakingJoinedAt,
  getMatchmakingRaceOutcome,
  getMatchStatus,
  getRaceCountdown,
  getRaceUser,
  getRaceWinners,
  getRoom,
  isMatchmakingSpectating,
  isMatchmakingWaiting,
  isPracticeShown,
} from "../../../states/tribe";
import { isTestActive, isTestFinished } from "../../../test/engine/state";
import { TribeHeader } from "./TribeHeader";
import { TribeTimer } from "./TribeTimer";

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
 * The tribe header of a room: during a match, the race (or the match's end)
 * with its winners and who is on match point; outside a match, a single race.
 * The room's countdowns on the right. Above the results table, the lobby's
 * spectated race and the race's test (`mutesInFocus` there). A matchmaking
 * room waiting for players says so, and never mutes.
 */
export function TribeRaceHeader(props: {
  class?: string;
  mutesInFocus?: boolean;
  largeFinish?: boolean;
}): JSXElement {
  return (
    <Switch
      fallback={
        <SingleRaceHeader
          class={props.class}
          mutesInFocus={props.mutesInFocus}
          largeFinish={props.largeFinish}
        />
      }
    >
      <Match when={isMatchmakingWaiting()}>
        <MatchmakingWaitingHeader class={props.class} />
      </Match>
      <Match when={getMatchStatus()}>
        {(status) => (
          <MatchHeader
            class={props.class}
            mutesInFocus={props.mutesInFocus}
            largeFinish={props.largeFinish}
            status={status()}
          />
        )}
      </Match>
      <Match when={getMatchmakingRaceOutcome()}>
        {(outcome) => (
          <RaceOutcomeHeader
            class={props.class}
            mutesInFocus={props.mutesInFocus}
            largeFinish={props.largeFinish}
            outcome={outcome()}
          />
        )}
      </Match>
    </Switch>
  );
}

/** Guests have nothing saved anyway. */
function isPracticeSavingDisabled(): boolean {
  return (
    isAuthenticated() &&
    (!getConfig.tribeSavePractice || !getConfig.resultSaving)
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
    <TribeHeader
      class={props.class}
      data-ui-element="tribeRaceHeader"
      title={
        isClosing()
          ? "Get ready!"
          : players() >= 2
            ? "Match found"
            : "Looking for players"
      }
      subtitle={
        <>
          {getRoom()?.name} · {players()}{" "}
          {players() === 1 ? "player" : "players"}
          <Show when={!isClosing()}> · waiting {waited()}</Show>
          {/* a practice ready to start */}
          <Show
            when={isPracticeShown() && !isTestActive() && !isTestFinished()}
          >
            {" "}
            · type to practice
            <Show when={isPracticeSavingDisabled()}>
              {" "}
              (saving disabled in the settings)
            </Show>
          </Show>
        </>
      }
      // the countdown to the race: the server holds it until 2 players
      right={() => (
        <Show when={players() >= 2}>
          <div class="text-5xl text-main">{getRaceCountdown()}</div>
        </Show>
      )}
    />
  );
}

/** A race outside a match: the room and its players; then who won it. */
function SingleRaceHeader(props: {
  class?: string;
  mutesInFocus?: boolean;
  largeFinish?: boolean;
}): JSXElement {
  const players = (): number => Object.keys(getRoom()?.users ?? {}).length;
  return (
    <TribeHeader
      class={props.class}
      data-ui-element="tribeRaceHeader"
      mutesInFocus={props.mutesInFocus}
      title={
        getRaceWinners().length > 0
          ? `${joinNames(getRaceWinners())} ${wins(getRaceWinners())} the race!`
          : "Single race"
      }
      subtitle={
        <>
          {getRoom()?.name} · {players()}{" "}
          {players() === 1 ? "player" : "players"}
        </>
      }
      right={(muted) => (
        <TribeTimer muted={muted()} largeFinish={props.largeFinish} />
      )}
    />
  );
}

type RaceOutcome = NonNullable<ReturnType<typeof getMatchmakingRaceOutcome>>;

/** A matchmaking match of one race, once it's over: who won it. */
function RaceOutcomeHeader(props: {
  class?: string;
  mutesInFocus?: boolean;
  largeFinish?: boolean;
  outcome: RaceOutcome;
}): JSXElement {
  return (
    <TribeHeader
      class={props.class}
      data-ui-element="tribeRaceHeader"
      mutesInFocus={props.mutesInFocus}
      title={raceOutcomeTitle(
        props.outcome.winners,
        props.outcome.cancelReason,
      )}
      subtitle={
        <Show when={props.outcome.cancelReason}>
          {(reason) => cancelText(reason())}
        </Show>
      }
      right={(muted) => (
        <TribeTimer muted={muted()} largeFinish={props.largeFinish} />
      )}
    />
  );
}

/** A race of a match, or the match's end: its winners, who is on match point. */
function MatchHeader(props: {
  class?: string;
  mutesInFocus?: boolean;
  largeFinish?: boolean;
  status: MatchStatus;
}): JSXElement {
  const status = (): MatchStatus => props.status;
  return (
    <TribeHeader
      class={props.class}
      data-ui-element="tribeRaceHeader"
      mutesInFocus={props.mutesInFocus}
      title={
        <Show
          when={!status().over}
          fallback={overTitle(status().winners, status().cancelReason)}
        >
          {isMatchmakingSpectating() ? "Spectating race" : "Race"}{" "}
          {status().race}
        </Show>
      }
      subtitle={
        <>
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
              {joinNames(status().winners)} {wins(status().winners)} the race
            </Show>
          </Show>
          <Show when={status().matchPoint.length > 0}>
            {" · "}
            <span class="text-main">
              Match point for {joinNames(status().matchPoint)}!
            </span>
          </Show>
        </>
      }
      right={(muted) => (
        <TribeTimer muted={muted()} largeFinish={props.largeFinish} />
      )}
    />
  );
}
