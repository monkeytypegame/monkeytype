import { describe, expect, it } from "vitest";
import { getResultSounds } from "../../src/ts/tribe/result-sounds";
import type { FinalPositionsData } from "../../src/ts/tribe/types";

const noCrowns = { raw: [], wpm: [], acc: [], consistency: [] };
const data: FinalPositionsData = {
  positions: { 1: [{ id: "winner" }], 2: [{ id: "me" }] },
  miniCrowns: noCrowns,
  wins: {},
  matchOver: false,
  health: {},
  damage: {},
  eliminated: [],
};
const options = {
  selfId: "me",
  isRacer: true,
  racerCount: 2,
  isMatch: false,
  isNewMatchPoint: false,
};
const crown = { ...noCrowns, acc: ["me"] };

describe("getResultSounds", () => {
  it("plays the finish, or the win", () => {
    expect(getResultSounds(data, options)).toEqual({ race: "finish" });
    expect(getResultSounds(data, { ...options, selfId: "winner" })).toEqual({
      race: "finish_win",
    });
  });

  it("plays the finish when nobody won", () => {
    expect(getResultSounds({ ...data, positions: {} }, options).race).toBe(
      "finish",
    );
  });

  it("leaves a won match to the match's end", () => {
    const over = { ...data, matchOver: true };
    const match = { ...options, isMatch: true };
    expect(getResultSounds(over, { ...match, selfId: "winner" })).toEqual({});
    expect(getResultSounds(over, match)).toEqual({ race: "finish" });
  });

  it("plays only the knock out when eliminated", () => {
    expect(
      getResultSounds(
        { ...data, eliminated: ["me"], damage: { me: 10 }, miniCrowns: crown },
        { ...options, isMatch: true, isNewMatchPoint: true },
      ),
    ).toEqual({ race: "eliminated" });
    // someone else's isn't heard
    expect(
      getResultSounds({ ...data, eliminated: ["winner"] }, options).race,
    ).toBe("finish");
  });

  it("adds one more: lost health, then match point, then a crown", () => {
    const all = { ...data, damage: { me: 10 }, miniCrowns: crown };
    const matchPoint = { ...options, isNewMatchPoint: true };
    expect(getResultSounds(all, matchPoint).extra).toBe("health_loss");
    // a winner's damage is 0
    const undamaged = { ...all, damage: { me: 0 } };
    expect(getResultSounds(undamaged, matchPoint).extra).toBe("match_point");
    expect(getResultSounds(undamaged, options).extra).toBe("crown");
    expect(
      getResultSounds(undamaged, { ...options, racerCount: 1 }).extra,
    ).toBeUndefined();
  });

  it("plays the finish and match point for spectators, nothing of a racer", () => {
    expect(
      getResultSounds(
        { ...data, miniCrowns: crown },
        { ...options, isRacer: false, isNewMatchPoint: true },
      ),
    ).toEqual({ race: "finish", extra: "match_point" });
  });
});
