import { mapRange } from "@monkeytype/util/numbers";
import { createMemo } from "solid-js";

import { getConfig } from "../config/store";
import { isTestActive, isTestFinished } from "../test/engine/state";
import {
  getRoom,
  getRoomState,
  getSelf,
  isRaceParticipant,
  isInARoom,
  isPracticeShown,
} from "../states/tribe";
import { ROOM_STATE } from "./types";

type TribeDelta = {
  // wpm difference to the second user when leading, to the leader otherwise
  // (negative); alone in the room, to the room's max wpm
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
    (a, b) => (b?.progress?.wpm ?? 0) - (a?.progress?.wpm ?? 0),
  );
  const leader = ordered[0];
  const second = ordered[1];
  if (leader === undefined) return undefined;

  const selfWpm = self.progress?.wpm ?? 0;

  if (leader.id === self.id) {
    const secondWpm = second?.progress?.wpm ?? 0;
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

// Both stay shown after the test finishes (the room's state moves on when the
// last player does): they fade out with the test, then the result hides it

export function isTribeDeltaTextVisible(): boolean {
  return (
    isInARoom() &&
    !isPracticeShown() &&
    getConfig.tribeDelta === "text" &&
    (isTestActive() || isTestFinished())
  );
}

export function isTribeDeltaBarVisible(): boolean {
  const state = getRoomState();
  return (
    isInARoom() &&
    !isPracticeShown() &&
    getConfig.tribeDelta === "bar" &&
    isRaceParticipant(getSelf()?.id) &&
    state !== undefined &&
    state !== ROOM_STATE.LOBBY &&
    state !== ROOM_STATE.RACE_INIT
  );
}

type BarHalfStep = { width: number; duration: number; delay: number };

/**
 * How each half of the delta bar moves to the new delta, given what it shows.
 * A lead change never shows both halves: the old side shrinks to 0 in the
 * first half of `duration`, then the new side grows from 0 in the second.
 * Otherwise each half moves over the whole `duration`.
 */
export function getDeltaBarSteps(
  from: Pick<TribeDelta, "aheadPercent" | "behindPercent">,
  to: Pick<TribeDelta, "aheadPercent" | "behindPercent">,
  duration: number,
): { ahead: BarHalfStep; behind: BarHalfStep } {
  const half = duration / 2;
  const step = (
    fromWidth: number,
    toWidth: number,
    otherFrom: number,
  ): BarHalfStep => {
    // the other side still shows: wait for it to shrink away
    if (fromWidth === 0 && toWidth > 0 && otherFrom > 0) {
      return { width: toWidth, duration: half, delay: half };
    }
    // shrinking away for the other side
    if (toWidth === 0 && fromWidth > 0) {
      return { width: 0, duration: half, delay: 0 };
    }
    return { width: toWidth, duration, delay: 0 };
  };
  return {
    ahead: step(from.aheadPercent, to.aheadPercent, from.behindPercent),
    behind: step(from.behindPercent, to.behindPercent, from.aheadPercent),
  };
}
