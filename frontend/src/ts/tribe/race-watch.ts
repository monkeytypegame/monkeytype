import {
  getRacers,
  getRoom,
  getSocketId,
  isRaceActive,
  isRaceParticipant,
} from "../states/tribe";
import { isTestFinished } from "../test/engine/state";
import { isConfigInfinite } from "./tribe-config";

/**
 * Out of an infinite race that others are still typing: the result screen
 * shows the race's words above the own result until the last one is done.
 */
export function isWatchingRace(): boolean {
  const room = getRoom();
  if (room === undefined || !isConfigInfinite(room.config)) return false;
  if (!isRaceActive() || !isTestFinished()) return false;
  const self = getSocketId();
  if (!isRaceParticipant(self)) return false;
  return getRacers().some(
    (user) =>
      user.id !== self && user.isFinished !== true && !user.isSpectating,
  );
}
