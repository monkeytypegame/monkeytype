import * as TribeState from "../../src/ts/states/tribe";
import {
  FinalPositionsData,
  Room,
  TribeMode,
  User,
} from "../../src/ts/tribe/types";

export const firstTo3: TribeMode = {
  mode: "firstTo",
  config: { firstTo: 3, secondsBetweenRace: 10 },
};

export const health1000: TribeMode = {
  mode: "health",
  config: {
    health: 1000,
    multiplier: 1,
    raceMultiplier: 0.1,
    secondsBetweenRace: 10,
  },
};

/** The race's results are final: empty but for `data`. */
export function finishRace(data: Partial<FinalPositionsData> = {}): void {
  TribeState.setFinalPositions({
    positions: {},
    miniCrowns: { wpm: [], acc: [], raw: [], consistency: [] },
    wins: {},
    matchOver: false,
    health: {},
    damage: {},
    eliminated: [],
    ...data,
  });
}

/** Puts the local user ("a") in a room with these users. */
export function enterRoom(users: User[], extra: Partial<Room> = {}): void {
  TribeState.setSocketId("a");
  TribeState.setRoom({
    id: "abcdef",
    state: "SHOWING_RESULTS",
    users: Object.fromEntries(users.map((u) => [u.id, u])),
    size: users.length,
    updateRate: 500,
    isPrivate: false,
    name: "room",
    config: { mode: "time", time: 15 } as Room["config"],
    tribeMode: { mode: "single" },
    maxRaw: 0,
    maxWpm: 0,
    minRaw: 0,
    minWpm: 0,
    seed: 0,
    ...extra,
  });
}

export function makeUser(id: string, extra: Partial<User> = {}): User {
  return { id, name: id, ...extra };
}

/** Starts a race with everyone in the room racing. */
export function startRace(): void {
  for (const id of Object.keys(TribeState.getRoom()?.users ?? {})) {
    TribeState.updateUser(id, { isReady: true });
  }
  TribeState.resetUsersForRace();
}
