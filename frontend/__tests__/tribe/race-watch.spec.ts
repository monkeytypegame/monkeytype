import { beforeEach, describe, expect, it, vi } from "vitest";

const { testFinished } = vi.hoisted(() => ({ testFinished: { value: true } }));
vi.mock("../../src/ts/test/engine/state", () => ({
  isTestFinished: () => testFinished.value,
}));

import * as TribeState from "../../src/ts/states/tribe";
import { isWatchingRace } from "../../src/ts/tribe/race-watch";
import type { Room } from "../../src/ts/tribe/types";
import { enterRoom, makeUser, startRace } from "../__harness__/tribe-room";

const infinite = { mode: "time", time: 0 } as Room["config"];

function racing(config?: Room["config"]): void {
  enterRoom([makeUser("a"), makeUser("b")], {
    ...(config !== undefined ? { config } : {}),
  });
  startRace();
  TribeState.setRoomState("RACE_ONGOING");
  TribeState.updateUser("a", { isFinished: true });
}

describe("isWatchingRace", () => {
  beforeEach(() => {
    testFinished.value = true;
  });

  it("is true while others still type an infinite race", () => {
    racing(infinite);
    expect(isWatchingRace()).toBe(true);
  });

  it("ends once the last one is done", () => {
    racing(infinite);
    TribeState.updateUser("b", { isFinished: true });
    expect(isWatchingRace()).toBe(false);
  });

  it("is false in races with an end", () => {
    racing();
    expect(isWatchingRace()).toBe(false);
  });

  it("is false while the own test still runs", () => {
    racing(infinite);
    testFinished.value = false;
    expect(isWatchingRace()).toBe(false);
  });
});
