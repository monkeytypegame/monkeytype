import { afterEach, describe, expect, it } from "vitest";

import * as TribeState from "../../src/ts/states/tribe";
import { canChangeConfig } from "../../src/ts/tribe/tribe-config-check";
import { enterRoom, makeUser } from "../__harness__/tribe-room";

afterEach(() => {
  TribeState.setRoom(undefined);
});

describe("canChangeConfig", () => {
  it("allows anything outside a room", () => {
    expect(canChangeConfig(false)).toBe(true);
  });

  it("lets the leader change the config in the lobby, not during a race", () => {
    enterRoom([makeUser("a", { isLeader: true })], { state: "LOBBY" });
    expect(canChangeConfig(false)).toBe(true);

    enterRoom([makeUser("a", { isLeader: true })], { state: "RACE_INIT" });
    expect(canChangeConfig(false)).toBe(false);
  });

  it("never lets others change it", () => {
    enterRoom([makeUser("a"), makeUser("b", { isLeader: true })], {
      state: "LOBBY",
    });
    expect(canChangeConfig(false)).toBe(false);
  });

  it("always lets the room's config apply, the leader's at a race's start too", () => {
    // a race applies the room's config again as it starts
    enterRoom([makeUser("a", { isLeader: true })], { state: "RACE_INIT" });
    expect(canChangeConfig(true)).toBe(true);

    enterRoom([makeUser("a"), makeUser("b", { isLeader: true })], {
      state: "RACE_INIT",
    });
    expect(canChangeConfig(true)).toBe(true);
  });
});
