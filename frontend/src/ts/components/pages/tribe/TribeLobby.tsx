import { JSXElement, Show } from "solid-js";

import { getUserId } from "../../../auth/state";
import { getConfig } from "../../../config/store";
import { createEffectOn } from "../../../hooks/effects";
import { navigate } from "../../../router/navigate";
import { getRoutePage } from "../../../states/router";
import {
  getRaceCountdown,
  getRaceParticipants,
  getRoom,
  getRoomState,
  getSocketId,
  hasAnyRaceParticipantFinished,
  isMatchInProgress,
  isMatchmakingRoom,
  isMatchmakingWaiting,
  isRaceParticipant,
  isWatchingRoom,
} from "../../../states/tribe";
import { areSpectatorWordsReady } from "../../../tribe/spectator-words";
import { joinMatchmaking, leaveRoom } from "../../../tribe/tribe";
import { ROOM_STATE } from "../../../tribe/types";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";
import { TribeResultTop } from "../test/result/TribeResultTop";
import { TribeBars } from "./TribeBars";
import { TribeChat } from "./TribeChat";
import { TribeHeader } from "./TribeHeader";
import { TribeInviteLink } from "./TribeInviteLink";
import { TribeLobbyAd } from "./TribeLobbyAd";
import { TribeRaceHeader } from "./TribeRaceHeader";
import { TribeRoomButtons } from "./TribeRoomButtons";
import { TribeRoomSettingsBar } from "./TribeRoomSettingsBar";
import { TribeSpectatorWords } from "./TribeSpectatorWords";
import { TribeUserPills } from "./TribeUserPills";

// the test page's typing test is as wide as the line width, unless unlimited
function isFullWidth(): boolean {
  return getConfig.maxLineWidth === 0 || getConfig.tapeMode !== "off";
}

// spectating a race that is in progress
function isSpectatingRace(): boolean {
  return (
    getRaceParticipants().length > 0 &&
    !isRaceParticipant(getSocketId()) &&
    getRoomState() !== ROOM_STATE.LOBBY
  );
}

/**
 * Someone else's race, from the countdown on: the standings once someone
 * finished, bars for those still typing and the race's words while someone
 * still types.
 */
function SpectatedRace(): JSXElement {
  // the race's words, while someone is still typing: from the countdown on,
  // when the racers see them too
  const showWords = (): boolean => {
    const state = getRoomState();
    return (
      isSpectatingRace() &&
      areSpectatorWordsReady() &&
      (state === ROOM_STATE.RACE_COUNTDOWN ||
        state === ROOM_STATE.RACE_ONGOING ||
        state === ROOM_STATE.RACE_ONE_FINISHED)
    );
  };

  return (
    <>
      {/* once someone finished: the standings, bars for those still typing */}
      <Show when={isSpectatingRace() && hasAnyRaceParticipantFinished()}>
        <TribeResultTop hideTimer />
      </Show>
      <Show
        when={
          isSpectatingRace() &&
          (!hasAnyRaceParticipantFinished() || showWords())
        }
      >
        {/* sized like the test page's typing test (a content grid of its
            own: line width, then its inline padding), so bars and words
            wrap as the racers see them */}
        <div
          class="content-grid w-full justify-self-center"
          style={{
            "max-width": isFullWidth() ? "100%" : `${getConfig.maxLineWidth}ch`,
          }}
        >
          <Show when={!hasAnyRaceParticipantFinished()}>
            {/* spaced by the test font size, sized like the page text */}
            <div class="full-width mb-[1em]">
              <TribeBars class="text-base" spectating />
            </div>
          </Show>
          <Show when={showWords()}>
            {/* like the test page's words: past the inline padding */}
            <TribeSpectatorWords class="full-width" />
          </Show>
        </div>
      </Show>
    </>
  );
}

export function TribeLobby(): JSXElement {
  return (
    <Show when={!isWatchingRoom()} fallback={<WatchedRoom />}>
      <JoinedRoom />
    </Show>
  );
}

/** What an admin watching any room sees: nothing here acts on the room but
 * the chat, which writes as "Admin". */
function WatchedRoom(): JSXElement {
  // the admin signed out: leaving the page stops watching (TribePage)
  createEffectOn(getUserId, () => void navigate({ to: "/login" }), {
    defer: true,
  });

  const userCount = (): number => Object.keys(getRoom()?.users ?? {}).length;
  const details = (): string =>
    [
      isMatchmakingRoom()
        ? "matchmaking"
        : getRoom()?.isPrivate
          ? "private room"
          : "public room",
      `${userCount()} ${userCount() === 1 ? "player" : "players"}`,
      ...(isMatchmakingWaiting() && (getRaceCountdown() ?? "") !== ""
        ? [`starts in ${getRaceCountdown()}`]
        : []),
    ].join(" · ");

  return (
    <div class="grid gap-8" data-ui-element="tribeWatchedRoom">
      <TribeHeader
        class="max-sm:grid-cols-1"
        title={getRoom()?.name}
        subtitle={
          <>
            <Fa icon="fa-eye" /> watching · {details()}
          </>
        }
        right={() => (
          <Button
            class="h-[4.5em] px-8"
            text="Stop watching"
            fa={{ icon: "fa-door-open" }}
            to="/tribe/admin"
          />
        )}
      />
      {/* waiting for players: it counts the player's own wait */}
      <Show when={isSpectatingRace() && !isMatchmakingWaiting()}>
        <TribeRaceHeader />
      </Show>
      <SpectatedRace />
      <TribeRoomSettingsBar />
      <div class="grid gap-8 sm:h-[25rem] sm:grid-cols-[3fr_1fr]">
        <Show
          when={!isMatchmakingRoom()}
          fallback={<div class="text-sub">Matchmaking has no chat</div>}
        >
          <TribeChat
            class="max-sm:h-[20rem]"
            isActive={getRoutePage() === "tribe"}
          />
        </Show>
        <TribeUserPills class="max-sm:-order-1 max-sm:max-h-[15rem]" />
      </div>
    </div>
  );
}

function JoinedRoom(): JSXElement {
  return (
    <Show when={!isMatchmakingRoom()} fallback={<MatchmakingSpectate />}>
      <div class="grid gap-8">
        <Show when={isSpectatingRace()}>
          <TribeRaceHeader />
        </Show>
        <SpectatedRace />
        <Show when={isSpectatingRace()}>
          <div class="h-1 rounded bg-sub-alt"></div>
        </Show>
        <RoomHeader />
        <TribeRoomSettingsBar />
        <div class="grid gap-8 sm:h-[25rem] sm:grid-cols-[3fr_1fr]">
          <TribeChat
            class="max-sm:h-[20rem]"
            isActive={getRoutePage() === "tribe"}
          />
          {/* above the chat on a phone */}
          <TribeUserPills class="max-sm:-order-1 max-sm:max-h-[15rem]" />
        </div>
        <TribeInviteLink />
        <TribeLobbyAd />
      </div>
    </Show>
  );
}

/**
 * A matchmaking room's tribe page: a member eliminated mid-match spectates
 * its races here, then sees how it ended. No chat, settings or players.
 */
function MatchmakingSpectate(): JSXElement {
  return (
    <div class="grid gap-8" data-ui-element="tribeMatchmakingSpectate">
      <TribeRaceHeader />
      <SpectatedRace />
      {/* between races (bars and standings gone) and once it's over: the
          match's standings */}
      <Show when={!isSpectatingRace()}>
        <TribeResultTop hideTimer />
      </Show>
      {/* as large as the lobby's start button */}
      <div class="grid justify-center gap-4 sm:grid-flow-col">
        <Show when={!isMatchInProgress()}>
          <Button
            class="h-[4.5em] w-[14rem]"
            text="Queue again"
            fa={{ icon: "fa-bolt" }}
            onClick={() => joinMatchmaking(getRoom()?.queue ?? 0)}
          />
        </Show>
        <Button
          class="h-[4.5em] w-[14rem]"
          text="Leave room"
          fa={{ icon: "fa-door-open" }}
          onClick={leaveRoom}
        />
      </div>
    </div>
  );
}

/** The lobby's room: its name, privacy and players; its buttons right. */
function RoomHeader(): JSXElement {
  const userCount = (): number => Object.keys(getRoom()?.users ?? {}).length;
  return (
    <TribeHeader
      class="max-sm:grid-cols-1 max-sm:gap-4"
      title={getRoom()?.name}
      subtitle={
        <>
          <Fa icon={getRoom()?.isPrivate ? "fa-lock" : "fa-lock-open"} />{" "}
          {getRoom()?.isPrivate ? "private" : "public"} room · {userCount()}{" "}
          {userCount() === 1 ? "player" : "players"}
        </>
      }
      right={() => (
        <TribeRoomButtons
          location="lobby"
          class="grid-flow-col grid-cols-[14rem_auto_auto] max-sm:grid-cols-[1fr_auto_auto]"
        />
      )}
    />
  );
}
