import { describe, it, expect, beforeEach } from "vitest";
import * as TribeState from "../../src/ts/states/tribe";
import { Room, User } from "../../src/ts/tribe/types";

function makeUser(id: string, extra: Partial<User> = {}): User {
  return { id, name: id, ...extra };
}

function makeRoom(users: User[]): Room {
  return {
    id: "abcdef",
    state: "LOBBY",
    users: Object.fromEntries(users.map((u) => [u.id, u])),
    size: users.length,
    updateRate: 500,
    isPrivate: false,
    name: "room",
    config: {} as Room["config"],
    maxRaw: 0,
    maxWpm: 0,
    minRaw: 0,
    minWpm: 0,
    seed: 0,
  };
}

describe("tribe store", () => {
  beforeEach(() => {
    TribeState.setRoom(undefined);
    TribeState.setSocketId("a");
  });

  it("setRoom replaces the previous room", () => {
    TribeState.setRoom(makeRoom([makeUser("a"), makeUser("b")]));
    TribeState.setRoom(makeRoom([makeUser("c")]));
    expect(Object.keys(TribeState.getRoom()?.users ?? {})).toEqual(["c"]);
    expect(TribeState.isInARoom()).toBe(true);
  });

  it("mutations are no-ops without a room", () => {
    TribeState.setRoomName("x");
    TribeState.addUser(makeUser("a"));
    expect(TribeState.getRoom()).toBeUndefined();
  });

  it("add/remove user updates size", () => {
    TribeState.setRoom(makeRoom([makeUser("a")]));
    TribeState.addUser(makeUser("b"));
    expect(TribeState.getRoom()?.size).toBe(2);
    TribeState.removeUser("a");
    expect(TribeState.getRoom()?.size).toBe(1);
    expect(TribeState.getRoom()?.users["a"]).toBeUndefined();
  });

  it("getSelf follows socket id and room", () => {
    TribeState.setRoom(makeRoom([makeUser("a"), makeUser("b")]));
    expect(TribeState.getSelf()?.id).toBe("a");
    TribeState.setSocketId("b");
    expect(TribeState.getSelf()?.id).toBe("b");
  });

  it("updateUser ignores undefined fields", () => {
    TribeState.setRoom(makeRoom([makeUser("a", { isReady: true })]));
    TribeState.updateUser("a", { isReady: undefined, isAfk: true });
    const user = TribeState.getRoom()?.users["a"];
    expect(user?.isReady).toBe(true);
    expect(user?.isAfk).toBe(true);
  });

  it("setLeader moves leadership", () => {
    TribeState.setRoom(
      makeRoom([
        makeUser("a", { isLeader: true }),
        makeUser("b", { isReady: true, isAfk: true }),
      ]),
    );
    TribeState.setLeader("b");
    const users = TribeState.getRoom()?.users;
    expect(users?.["a"]?.isLeader).toBeUndefined();
    expect(users?.["b"]).toMatchObject({
      isLeader: true,
      isAfk: false,
      isReady: false,
    });
    expect(TribeState.isLeader()).toBe(false);
  });

  it("resetUsersForRace marks ready non-afk users as typing", () => {
    TribeState.setRoom(
      makeRoom([
        makeUser("a", { isLeader: true, isFinished: true }),
        makeUser("b", { isReady: true, isAfk: true }),
        makeUser("c"),
      ]),
    );
    TribeState.resetUsersForRace();
    const users = TribeState.getRoom()?.users;
    expect(users?.["a"]).toMatchObject({ isTyping: true, isFinished: false });
    expect(users?.["b"]?.isTyping).toBeUndefined();
    expect(users?.["c"]?.isTyping).toBeUndefined();
  });

  it("setUserResult marks user finished", () => {
    TribeState.setRoom(makeRoom([makeUser("a", { isTyping: true })]));
    TribeState.setUserResult("a", undefined);
    expect(TribeState.getRoom()?.users["a"]).toMatchObject({
      isFinished: true,
      isTyping: false,
    });
  });

  it("isRaceActive", () => {
    TribeState.setRoom(makeRoom([]));
    expect(TribeState.isRaceActive()).toBe(false);
    TribeState.setRoomState("RACE_ONGOING");
    expect(TribeState.isRaceActive()).toBe(true);
  });

  it("resetUsersForRace stores participants, kept after they leave", () => {
    TribeState.setRoom(
      makeRoom([
        makeUser("a", { isLeader: true }),
        makeUser("b", { isReady: true }),
        makeUser("c"),
      ]),
    );
    TribeState.resetUsersForRace();
    TribeState.removeUser("b");
    expect(TribeState.getRaceParticipants().map((p) => p.id)).toEqual([
      "a",
      "b",
    ]);
    expect(TribeState.isRaceParticipant("b")).toBe(true);
    expect(TribeState.isRaceParticipant("c")).toBe(false);
  });

  it("setFinalPositions stores positions and total points", () => {
    TribeState.setRoom(makeRoom([makeUser("a"), makeUser("b")]));
    TribeState.setFinalPositions(
      {
        1: [{ id: "b", newPoints: 3, newPointsTotal: 10 }],
        2: [{ id: "a", newPoints: 1, newPointsTotal: 4 }],
      },
      { wpm: ["b"], acc: [], raw: [], consistency: [] },
    );
    expect(TribeState.getRacePosition("b")).toEqual({
      position: 1,
      newPoints: 3,
    });
    expect(TribeState.getRoom()?.users["a"]?.points).toBe(4);
    expect(TribeState.getSortedUsers().map((u) => u.id)).toEqual(["b", "a"]);
    expect(TribeState.getMiniCrowns()?.wpm).toEqual(["b"]);
  });

  it("setRoom clears race data", () => {
    TribeState.setRoom(makeRoom([makeUser("a", { isLeader: true })]));
    TribeState.resetUsersForRace();
    TribeState.setRoom(makeRoom([makeUser("a")]));
    expect(TribeState.getRaceParticipants()).toEqual([]);
  });

  it("getTribeView follows client state", () => {
    TribeState.setClientState("DISCONNECTED");
    expect(TribeState.getTribeView()).toBe("preloader");
    TribeState.setClientState("CONNECTED");
    expect(TribeState.getTribeView()).toBe("menu");
    TribeState.setIsJoiningRoom(true);
    expect(TribeState.getTribeView()).toBe("preloader");
    TribeState.setIsJoiningRoom(false);
    TribeState.setClientState("IN_ROOM");
    expect(TribeState.getTribeView()).toBe("lobby");
  });

  it("canEditRoom only between races", () => {
    TribeState.setRoom(makeRoom([]));
    expect(TribeState.canEditRoom()).toBe(true);
    TribeState.setRoomState("RACE_ONGOING");
    expect(TribeState.canEditRoom()).toBe(false);
    TribeState.setRoomState("READY_TO_CONTINUE");
    expect(TribeState.canEditRoom()).toBe(true);
  });
});
