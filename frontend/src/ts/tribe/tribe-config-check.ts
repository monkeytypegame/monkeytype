import { getRoom, getSelf } from "../states/tribe";

export function canChangeConfig(override: boolean): boolean {
  const room = getRoom();

  if (room === undefined) return true;
  // tribe applying the room's config (eg. at a race's start) always goes
  if (override) return true;

  if (getSelf()?.isLeader) {
    // nothing about the room changes during a match
    if (room.match !== undefined) return false;
    if (
      room.state !== "LOBBY" &&
      room.state !== "READY_TO_CONTINUE" &&
      room.state !== "SHOWING_RESULTS"
    ) {
      return false;
    }
    //is leader, allow
    return true;
  }
  // not leader: only the room changes it
  return false;
}
