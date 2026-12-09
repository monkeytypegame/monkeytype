import { JSXElement, Show } from "solid-js";

import { getConfig } from "../../../config/store";
import { getRoutePage } from "../../../states/router";
import {
  getRaceParticipants,
  getRoom,
  getRoomState,
  getSocketId,
  hasAnyRaceParticipantFinished,
  isRaceParticipant,
} from "../../../states/tribe";
import { areSpectatorWordsReady } from "../../../tribe/spectator-words";
import { ROOM_STATE } from "../../../tribe/types";
import { Fa } from "../../common/Fa";
import { TribeResultHeader } from "../test/result/TribeResultHeader";
import { TribeResultTop } from "../test/result/TribeResultTop";
import { TribeBars } from "./TribeBars";
import { TribeChat } from "./TribeChat";
import { TribeInviteLink } from "./TribeInviteLink";
import { TribeRoomButtons } from "./TribeRoomButtons";
import { TribeRoomSettingsBar } from "./TribeRoomSettingsBar";
import { TribeSpectatorWords } from "./TribeSpectatorWords";
import { TribeUserPills } from "./TribeUserPills";

// the test page's typing test is as wide as the line width, unless unlimited
function isFullWidth(): boolean {
  return getConfig.maxLineWidth === 0 || getConfig.tapeMode !== "off";
}

export function TribeLobby(): JSXElement {
  // spectating a race that is in progress
  const showBars = (): boolean =>
    getRaceParticipants().length > 0 &&
    !isRaceParticipant(getSocketId()) &&
    getRoomState() !== ROOM_STATE.LOBBY;
  // the race's words, while someone is still typing: from the countdown on,
  // when the racers see them too
  const showWords = (): boolean => {
    const state = getRoomState();
    return (
      showBars() &&
      areSpectatorWordsReady() &&
      (state === ROOM_STATE.RACE_COUNTDOWN ||
        state === ROOM_STATE.RACE_ONGOING ||
        state === ROOM_STATE.RACE_ONE_FINISHED)
    );
  };

  return (
    <div class="grid gap-8">
      <Show when={showBars()}>
        <TribeResultHeader />
      </Show>
      {/* once someone finished: the standings, bars for those still typing */}
      <Show when={showBars() && hasAnyRaceParticipantFinished()}>
        <TribeResultTop hideTimer />
      </Show>
      <Show
        when={showBars() && (!hasAnyRaceParticipantFinished() || showWords())}
      >
        {/* sized like the test page's typing test (a content grid of its
            own: line width, then its inline padding), so bars and words
            wrap as the racers see them */}
        <div
          class="content-grid w-full justify-self-center"
          style={{
            "max-width": isFullWidth() ? "100%" : `${getConfig.maxLineWidth}ch`,
            "font-size": `${getConfig.fontSize}rem`,
          }}
        >
          <Show when={!hasAnyRaceParticipantFinished()}>
            <TribeBars class="mb-[1em] text-base" spectating />
          </Show>
          <Show when={showWords()}>
            {/* like the test page's words: past the inline padding */}
            <TribeSpectatorWords class="full-width" />
          </Show>
        </div>
      </Show>
      <Show when={showBars()}>
        <div class="h-1 rounded bg-sub-alt"></div>
      </Show>
      <div class="grid grid-cols-[1fr_auto] items-center gap-8">
        <RoomTitle />
        <TribeRoomButtons
          location="lobby"
          class="grid-flow-col grid-cols-[14rem_auto_auto]"
        />
      </div>
      <TribeRoomSettingsBar />
      <div class="grid grid-cols-[3fr_1fr] gap-8">
        <TribeChat isActive={getRoutePage() === "tribe"} />
        <TribeUserPills />
      </div>
      <TribeInviteLink />
    </div>
  );
}

function RoomTitle(): JSXElement {
  const userCount = (): number => Object.keys(getRoom()?.users ?? {}).length;
  return (
    <div class="grid">
      <div class="text-3xl">{getRoom()?.name}</div>
      <div class="text-sub">
        <Fa icon={getRoom()?.isPrivate ? "fa-lock" : "fa-lock-open"} />{" "}
        {getRoom()?.isPrivate ? "private" : "public"} room · {userCount()}{" "}
        {userCount() === 1 ? "player" : "players"}
      </div>
    </div>
  );
}
