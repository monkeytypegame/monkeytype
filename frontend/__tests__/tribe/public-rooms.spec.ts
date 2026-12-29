import { describe, expect, it } from "vitest";
import { getDefaultConfig } from "../../src/ts/constants/default-config";
import {
  filterRooms,
  getMatchText,
  getModifierTexts,
  getRoomStatus,
  getTestText,
  noRoomFilters,
} from "../../src/ts/tribe/public-rooms";
import type { PublicRoomData, RoomConfig } from "../../src/ts/tribe/types";

function config(overrides: Partial<RoomConfig> = {}): RoomConfig {
  return { ...(getDefaultConfig() as unknown as RoomConfig), ...overrides };
}

function room(overrides: Partial<PublicRoomData>): PublicRoomData {
  return {
    id: "a",
    name: "a",
    size: 2,
    state: "LOBBY",
    config: config(),
    tribeMode: { mode: "single" },
    ...overrides,
  };
}

describe("public rooms", () => {
  it("filters by every filter at once", () => {
    const rooms = [
      room({ id: "plain" }),
      room({ id: "words", config: config({ mode: "words" }) }),
      room({ id: "german", config: config({ language: "german" }) }),
      room({ id: "racing", state: "RACE_ONGOING" }),
      room({ id: "full", size: 50 }),
      room({
        id: "health",
        tribeMode: {
          mode: "health",
          config: { health: 500, raceMultiplier: 0, secondsBetweenRace: 5 },
        },
      }),
    ];
    const ids = (filters: Partial<typeof noRoomFilters>): string[] =>
      filterRooms(rooms, { ...noRoomFilters, ...filters }).map((it) => it.id);

    expect(ids({})).toHaveLength(rooms.length);
    expect(ids({ mode: "words" })).toEqual(["words"]);
    expect(ids({ language: "german" })).toEqual(["german"]);
    expect(ids({ match: "health" })).toEqual(["health"]);
    expect(ids({ onlyJoinable: true, mode: "time", match: "single" })).toEqual([
      "plain",
      "german",
    ]);
  });

  it("describes the test", () => {
    expect(getTestText(config({ mode: "time", time: 30 }))).toBe("time 30");
    expect(getTestText(config({ mode: "words", words: 0 }))).toBe(
      "words infinite",
    );
    expect(getTestText(config({ mode: "quote", quoteLength: [1, 3] }))).toBe(
      "quote medium, thicc",
    );
    expect(
      getTestText(config({ mode: "quote", quoteLength: [0, 1, 2, 3] })),
    ).toBe("quote");
    expect(getTestText(config({ mode: "custom" }))).toBe("custom");
    expect(getModifierTexts(config())).toEqual([]);
    expect(
      getModifierTexts(
        config({
          punctuation: true,
          funbox: ["choo_choo"],
          difficulty: "master",
        }),
      ),
    ).toEqual(["master", "punctuation", "choo choo"]);
  });

  it("describes the match and the status", () => {
    expect(getMatchText({ mode: "single" })).toBe("single race");
    expect(
      getMatchText({
        mode: "firstTo",
        config: { firstTo: 3, secondsBetweenRace: 5 },
      }),
    ).toBe("first to 3");
    expect(getRoomStatus("LOBBY")).toBe("in lobby");
    expect(getRoomStatus("RACE_COUNTDOWN")).toBe("racing");
    expect(getRoomStatus("READY_TO_CONTINUE")).toBe("results");
  });
});
