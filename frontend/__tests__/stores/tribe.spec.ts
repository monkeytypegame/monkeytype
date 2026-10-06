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
});
