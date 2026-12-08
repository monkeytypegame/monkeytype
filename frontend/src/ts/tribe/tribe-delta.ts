import { mapRange } from "@monkeytype/util/numbers";
import { createMemo } from "solid-js";

import { getConfig } from "../config/store";
import { isTestActive } from "../test/engine/state";
import {
  getRoom,
  getRoomState,
  getSelf,
  isInARoom,
  isRaceParticipant,
} from "../states/tribe";
import { ROOM_STATE } from "./types";

export type TribeDelta = {
  // wpm difference to the second user when leading, to the leader otherwise (negative)
  value: number;
  // bar fill, 0-100
  aheadPercent: number;
  behindPercent: number;
};

export const getTribeDelta = createMemo((): TribeDelta | undefined => {
  const room = getRoom();
  const self = getSelf();
  if (room === undefined || self === undefined) return undefined;

  const ordered = Object.values(room.users).sort(
    (a, b) => (b.progress?.wpm ?? 0) - (a.progress?.wpm ?? 0),
  );
  const leader = ordered[0];
  const second = ordered[1];
  if (leader === undefined || second === undefined) return undefined;

  const selfWpm = self.progress?.wpm ?? 0;

  if (leader.id === self.id) {
    const secondWpm = second.progress?.wpm ?? 0;
    return {
      value: selfWpm - secondWpm,
      aheadPercent: mapRange(selfWpm, secondWpm, room.maxWpm, 0, 100),
      behindPercent: 0,
    };
  }

  const leaderWpm = leader.progress?.wpm ?? 0;
  const value = -(leaderWpm - selfWpm);
  return {
    value,
    aheadPercent: 0,
    behindPercent:
      value < 0
        ? Math.abs(mapRange(selfWpm, room.minWpm, leaderWpm, 100, 0))
        : 0,
  };
});

export function isTribeDeltaTextVisible(): boolean {
  return isInARoom() && isTestActive() && getConfig.tribeDelta === "text";
}

// no finished check: the bar fades out with the test, then the result hides it
export function isTribeDeltaBarVisible(): boolean {
  const state = getRoomState();
  return (
    isInARoom() &&
    getConfig.tribeDelta === "bar" &&
    isRaceParticipant(getSelf()?.id) &&
    (state === ROOM_STATE.RACE_COUNTDOWN ||
      state === ROOM_STATE.RACE_ONGOING ||
      state === ROOM_STATE.RACE_ONE_FINISHED)
  );
}
