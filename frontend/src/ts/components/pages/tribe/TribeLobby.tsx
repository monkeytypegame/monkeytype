import { JSXElement, Show } from "solid-js";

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
import { TribeResultTop } from "../test/result/TribeResultTop";
import { TribeBars } from "./TribeBars";
import { TribeChat } from "./TribeChat";
import { TribeInviteLink } from "./TribeInviteLink";
import { TribeRoomButtons } from "./TribeRoomButtons";
import { TribeRoomSettingsBar } from "./TribeRoomSettingsBar";
import { TribeSpectatorWords } from "./TribeSpectatorWords";
import { TribeTimer } from "./TribeTimer";
import { TribeUserPills } from "./TribeUserPills";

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
        <TribeTimer />
      </Show>
      <Show when={showBars()}>
        {/* once someone finished: the standings, bars for those still typing */}
        <Show
          when={hasAnyRaceParticipantFinished()}
          fallback={<TribeBars showEliminated spectating />}
        >
          <TribeResultTop hideTimer />
        </Show>
      </Show>
      <Show when={showWords()}>
        <TribeSpectatorWords />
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
