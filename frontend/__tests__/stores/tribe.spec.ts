import { createEffect, createRoot, on } from "solid-js";
import { describe, it, expect, beforeEach } from "vitest";
import * as TribeState from "../../src/ts/states/tribe";
import { Room, User } from "../../src/ts/tribe/types";
import { finishRace, health1000 } from "../__harness__/tribe-room";

function makeUser(id: string, extra: Partial<User> = {}): User {
  return { id, key: `key-${id}`, name: id, ...extra };
}

function makeRoom(users: User[]): Room {
  return {
    id: "abcdef",
    state: "LOBBY",
    users: Object.fromEntries(users.map((u) => [u.id, u])),
    size: users.length,
    isPrivate: false,
    name: "room",
    config: {} as Room["config"],
    tribeMode: { mode: "single" },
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

  it("finds users by their race tick key, as they come and go", () => {
    expect(TribeState.getUserIdByKey("0")).toBeUndefined();
    TribeState.setRoom(
      makeRoom([makeUser("a", { key: "0" }), makeUser("b", { key: "1" })]),
    );
    expect(TribeState.getUserIdByKey("1")).toBe("b");

    TribeState.removeUser("b");
    expect(TribeState.getUserIdByKey("1")).toBeUndefined();
    TribeState.addUser(makeUser("b", { key: "2" }));
    expect(TribeState.getUserIdByKey("1")).toBeUndefined();
    expect(TribeState.getUserIdByKey("2")).toBe("b");

    // another room's keys start over
    TribeState.setRoom(makeRoom([makeUser("c", { key: "0" })]));
    expect(TribeState.getUserIdByKey("0")).toBe("c");
    expect(TribeState.getUserIdByKey("2")).toBeUndefined();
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
    TribeState.updateUser("a", { isReady: undefined, isSpectating: true });
    const user = TribeState.getRoom()?.users["a"];
    expect(user?.isReady).toBe(true);
    expect(user?.isSpectating).toBe(true);
  });

  it("setLeader moves leadership, a spectator keeps spectating", () => {
    TribeState.setRoom(
      makeRoom([
        makeUser("a", { isLeader: true }),
        makeUser("b", { isReady: true, isSpectating: true }),
      ]),
    );
    TribeState.setLeader("b");
    const users = TribeState.getRoom()?.users;
    expect(users?.["a"]?.isLeader).toBeUndefined();
    expect(users?.["b"]).toMatchObject({
      isLeader: true,
      isSpectating: true,
      isReady: false,
    });
    expect(TribeState.isLeader()).toBe(false);
  });

  it("resetUsersForRace marks ready users not spectating as typing", () => {
    TribeState.setRoom(
      makeRoom([
        makeUser("a", { isLeader: true, isFinished: true }),
        makeUser("b", { isReady: true, isSpectating: true }),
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

  it("setFinalPositions stores positions", () => {
    TribeState.setRoom(makeRoom([makeUser("a"), makeUser("b")]));
    finishRace({
      positions: { 1: [{ id: "b" }], 2: [{ id: "a" }] },
      miniCrowns: { wpm: ["b"], acc: [], raw: [], consistency: [] },
    });
    expect(TribeState.getRacePosition("b")).toEqual({ position: 1 });
    expect(TribeState.getRacePosition("a")).toEqual({ position: 2 });
    expect(TribeState.getMiniCrowns()?.wpm).toEqual(["b"]);
  });

  describe("match", () => {
    const firstTo3: Room["tribeMode"] = {
      mode: "firstTo",
      config: { firstTo: 3, secondsBetweenRace: 10 },
    };

    function makeFirstToRoom(users: User[]): Room {
      return { ...makeRoom(users), tribeMode: firstTo3 };
    }

    it("startMatch resets wins: members to 0, others none", () => {
      TribeState.setRoom(
        makeFirstToRoom([
          makeUser("a", { wins: 2 }),
          makeUser("b", { wins: 3 }),
          makeUser("c", { wins: 1 }),
        ]),
      );
      TribeState.startMatch(["a", "b"]);
      const users = TribeState.getRoom()?.users;
      expect(users?.["a"]?.wins).toBe(0);
      expect(users?.["b"]?.wins).toBe(0);
      expect(users?.["c"]?.wins).toBeUndefined();
      expect(TribeState.getRoom()?.match).toEqual({
        members: ["a", "b"],
        wins: { a: 0, b: 0 },
      });
      expect(TribeState.isMatchInProgress()).toBe(true);
    });

    it("members race without readying up, unless spectating", () => {
      TribeState.setRoom(
        makeFirstToRoom([
          makeUser("a", { isLeader: true }),
          makeUser("b"),
          makeUser("c", { isSpectating: true }),
          makeUser("d", { isReady: true }),
        ]),
      );
      TribeState.startMatch(["a", "b", "c"]);
      TribeState.resetUsersForRace();
      expect(TribeState.getRaceParticipants().map((p) => p.id)).toEqual([
        "a",
        "b",
      ]);
    });

    it("final positions set wins and end the match on matchOver", () => {
      TribeState.setRoom(makeFirstToRoom([makeUser("a"), makeUser("b")]));
      TribeState.startMatch(["a", "b"]);
      finishRace({ wins: { a: 1, b: 0 } });
      expect(TribeState.getRoom()?.users["a"]?.wins).toBe(1);
      expect(TribeState.getRoom()?.match?.wins).toEqual({ a: 1, b: 0 });
      expect(TribeState.isMatchInProgress()).toBe(true);

      finishRace({ wins: { a: 3, b: 0 }, matchOver: true });
      expect(TribeState.isMatchInProgress()).toBe(false);

      TribeState.endMatch();
      expect(TribeState.getRoom()?.match).toBeUndefined();
      // the final wins stay until the next match starts
      expect(TribeState.getRoom()?.users["a"]?.wins).toBe(3);
      expect(TribeState.getWinsDotsCount()).toBe(3);
    });

    it("a member who leaves loses their wins", () => {
      TribeState.setRoom(makeFirstToRoom([makeUser("a"), makeUser("b")]));
      TribeState.startMatch(["a", "b"]);
      TribeState.removeUser("b");
      expect(TribeState.getRoom()?.match).toEqual({
        members: ["a"],
        wins: { a: 0 },
      });
    });

    it("getWinsDotsCount only in first to with wins to show", () => {
      TribeState.setRoom(makeRoom([makeUser("a", { wins: 1 })]));
      expect(TribeState.getWinsDotsCount()).toBeUndefined();
      TribeState.setRoom(makeFirstToRoom([makeUser("a", { wins: 1 })]));
      expect(TribeState.getWinsDotsCount()).toBe(3);
      TribeState.setRoom(makeFirstToRoom([makeUser("a")]));
      expect(TribeState.getWinsDotsCount()).toBeUndefined();
      TribeState.startMatch(["a"]);
      expect(TribeState.getWinsDotsCount()).toBe(3);
    });

    it("setRoomTribeMode clears the last match's wins", () => {
      TribeState.setRoom(makeFirstToRoom([makeUser("a", { wins: 2 })]));
      TribeState.setRoomTribeMode(firstTo3);
      expect(TribeState.getRoom()?.users["a"]?.wins).toBeUndefined();
      expect(TribeState.getWinsDotsCount()).toBeUndefined();
    });
  });

  describe("health match", () => {
    function makeHealthRoom(users: User[]): Room {
      return { ...makeRoom(users), tribeMode: health1000 };
    }

    it("joining mid-match takes the elimination order from the server", () => {
      TribeState.setRoom({
        ...makeHealthRoom([makeUser("a"), makeUser("b"), makeUser("c")]),
        match: {
          members: ["c"],
          wins: { a: 0, b: 0, c: 0 },
          health: { a: 0, b: 0, c: 1000 },
          eliminated: ["b", "a"],
        },
      });
      // the latest eliminated first
      expect(TribeState.getEliminatedMembers().map((m) => m.id)).toEqual([
        "a",
        "b",
      ]);
    });

    it("startMatch sets members to the config's health, others none", () => {
      TribeState.setRoom(
        makeHealthRoom([
          makeUser("a", { health: 0 }),
          makeUser("b"),
          makeUser("c", { health: 300 }),
        ]),
      );
      TribeState.startMatch(["a", "b"]);
      const users = TribeState.getRoom()?.users;
      expect(users?.["a"]?.health).toBe(1000);
      expect(users?.["b"]?.health).toBe(1000);
      expect(users?.["c"]?.health).toBeUndefined();
      expect(TribeState.getRoom()?.match?.health).toEqual({
        a: 1000,
        b: 1000,
      });
      expect(TribeState.getStartingHealth()).toBe(1000);
    });

    it("first to matches have no health", () => {
      TribeState.setRoom({
        ...makeRoom([makeUser("a", { health: 200 })]),
        tribeMode: {
          mode: "firstTo",
          config: { firstTo: 3, secondsBetweenRace: 10 },
        },
      });
      TribeState.startMatch(["a"]);
      expect(TribeState.getRoom()?.users["a"]?.health).toBeUndefined();
      expect(TribeState.getRoom()?.match?.health).toBeUndefined();
      expect(TribeState.getStartingHealth()).toBeUndefined();
    });

    it("final positions set health and damage, eliminated members leave the match", () => {
      TribeState.setRoom(
        makeHealthRoom([makeUser("a"), makeUser("b"), makeUser("c")]),
      );
      TribeState.startMatch(["a", "b", "c"]);
      TribeState.resetUsersForRace();
      finishRace({
        health: { a: 1000, b: 600, c: 0 },
        damage: { a: 0, b: 400, c: 1000 },
        eliminated: ["c"],
      });
      const users = TribeState.getRoom()?.users;
      expect(users?.["b"]?.health).toBe(600);
      expect(users?.["c"]?.health).toBe(0);
      expect(TribeState.getRoom()?.match).toEqual({
        members: ["a", "b"],
        wins: { a: 0, b: 0, c: 0 },
        health: { a: 1000, b: 600, c: 0 },
      });
      expect(TribeState.getRaceDamage("a")).toBe(0);
      expect(TribeState.getRaceDamage("b")).toBe(400);
      expect(TribeState.getEliminatedMembers().map((m) => m.id)).toEqual(["c"]);

      // not a racer from the next race on, damage resets
      TribeState.resetUsersForRace();
      expect(TribeState.getRaceParticipants().map((p) => p.id)).toEqual([
        "a",
        "b",
      ]);
      expect(TribeState.getRaceDamage("b")).toBe(0);
    });

    it("a member who leaves loses their health", () => {
      TribeState.setRoom(makeHealthRoom([makeUser("a"), makeUser("b")]));
      TribeState.startMatch(["a", "b"]);
      TribeState.removeUser("b");
      expect(TribeState.getRoom()?.match?.health).toEqual({ a: 1000 });
      expect(TribeState.getEliminatedMembers()).toEqual([]);
    });

    it("keeps the final health after the match ended", () => {
      TribeState.setRoom(makeHealthRoom([makeUser("a"), makeUser("b")]));
      TribeState.startMatch(["a", "b"]);
      finishRace({
        health: { a: 800, b: 0 },
        eliminated: ["b"],
        matchOver: true,
      });
      TribeState.endMatch();
      expect(TribeState.getRoom()?.users["a"]?.health).toBe(800);
      expect(TribeState.getStartingHealth()).toBe(1000);
      // listed until the next match starts
      expect(TribeState.getEliminatedMembers()).toEqual([
        { id: "b", name: "b" },
      ]);
      TribeState.startMatch(["a", "b"]);
      expect(TribeState.getEliminatedMembers()).toEqual([]);
    });

    it("setRoomTribeMode clears the last match's health", () => {
      TribeState.setRoom(makeHealthRoom([makeUser("a", { health: 200 })]));
      TribeState.setRoomTribeMode(health1000);
      expect(TribeState.getRoom()?.users["a"]?.health).toBeUndefined();
      expect(TribeState.getStartingHealth()).toBeUndefined();
    });
  });

  it("leaving freezes the result, a disconnect doesn't", () => {
    let freezes = 0;
    createRoot(() => {
      createEffect(
        on(TribeState.trackResultFreeze, () => freezes++, { defer: true }),
      );
    });
    TribeState.setRoom(makeRoom([makeUser("a")]));
    TribeState.setRoom(undefined);
    expect(freezes).toBe(1);
    TribeState.setRoom(makeRoom([makeUser("a")]));
    TribeState.setRoom(undefined, { freeze: false });
    expect(freezes).toBe(1);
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

describe("matchmaking room", () => {
  beforeEach(() => {
    TribeState.setSocketId("a");
    TribeState.setRoom({
      ...makeRoom([makeUser("a"), makeUser("b")]),
      type: "mm",
      state: "RACE_COUNTDOWN",
    });
    TribeState.resetUsersForRace();
  });

  it("is waiting during its first countdown, until the match starts", () => {
    expect(TribeState.isMatchmakingWaiting()).toBe(true);
    TribeState.startMatch(["a", "b"]);
    expect(TribeState.isMatchmakingWaiting()).toBe(false);
  });

  it("races everyone, without readying up", () => {
    expect(TribeState.getRaceParticipants().map((p) => p.id)).toEqual([
      "a",
      "b",
    ]);
    expect(TribeState.getRoom()?.users["b"]?.isTyping).toBe(true);
  });

  it("joiners race, leavers are gone from the race while waiting", () => {
    TribeState.addUser(makeUser("c"));
    expect(TribeState.getRoom()?.users["c"]?.isTyping).toBe(true);
    TribeState.removeUser("b");
    expect(TribeState.getRaceParticipants().map((p) => p.id)).toEqual([
      "a",
      "c",
    ]);
  });

  it("keeps leavers in the race once it's on", () => {
    TribeState.startMatch(["a", "b"]);
    TribeState.setRoomState("RACE_ONGOING");
    TribeState.removeUser("b");
    expect(TribeState.getRaceParticipants().map((p) => p.id)).toEqual([
      "a",
      "b",
    ]);
  });
});

describe("tribe view and the admission queue", () => {
  beforeEach(() => {
    TribeState.setRoom(undefined);
    TribeState.setIsJoiningRoom(false);
    TribeState.setQueue(undefined);
    TribeState.setClientState("CONNECTED");
  });

  it("shows the menu once let in, and with no queue info", () => {
    expect(TribeState.getTribeView()).toBe("menu");
    TribeState.setQueue({ admitted: true, reconnectToken: "t" });
    expect(TribeState.getTribeView()).toBe("menu");
  });

  it("shows the queue while waiting, even with a join pending", () => {
    TribeState.setIsJoiningRoom(true);
    TribeState.setQueue({ admitted: false, position: 2, size: 5 });
    expect(TribeState.isWaitingInQueue()).toBe(true);
    expect(TribeState.getTribeView()).toBe("queue");
    TribeState.setQueue({ admitted: true, reconnectToken: "t" });
    expect(TribeState.getTribeView()).toBe("preloader");
  });

  it("keeps the lobby and the preloader over the queue", () => {
    TribeState.setQueue({ admitted: false, position: 1, size: 1 });
    TribeState.setClientState("IN_ROOM");
    expect(TribeState.getTribeView()).toBe("lobby");
    TribeState.setClientState("DISCONNECTED");
    expect(TribeState.getTribeView()).toBe("preloader");
  });
});
