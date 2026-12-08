import { getRoom, getSelf } from "../states/tribe";

export function canChangeConfig(override: boolean): boolean {
  const room = getRoom();

  if (room === undefined) return true;

  if (getSelf()?.isLeader) {
    // nothing about the room changes during a match
    if (room.match !== undefined && !override) return false;
    if (
      room.state !== "LOBBY" &&
      room.state !== "READY_TO_CONTINUE" &&
      room.state !== "SHOWING_RESULTS"
    ) {
      return false;
    }
    //is leader, allow
    return true;
  } else {
    //not leader, check if its being forced by tribe
    if (override) {
      return true;
    } else {
      return false;
    }
  }
}
