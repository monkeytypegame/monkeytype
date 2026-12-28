import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/ts/tribe/tribe-socket", () => ({
  default: { out: { room: { updateConfig: vi.fn() } } },
}));

import { applyConfig } from "../../src/ts/config/lifecycle";
import { setConfig } from "../../src/ts/config/setters";
import { getConfig } from "../../src/ts/config/store";
import { getDefaultConfig } from "../../src/ts/constants/default-config";
import {
  clearAllNotifications,
  getNotifications,
} from "../../src/ts/states/notifications";
import * as TribeState from "../../src/ts/states/tribe";
import { MAX_TIME_SECONDS, MAX_WORDS } from "../../src/ts/tribe/config-limits";
import { getTribeConfig } from "../../src/ts/tribe/tribe-config";
import { enterRoom, makeUser } from "../__harness__/tribe-room";

const messages = (): string[] => getNotifications().map((it) => it.message);

describe("tribe's config limits", () => {
  beforeEach(async () => {
    TribeState.setRoom(undefined);
    await applyConfig(getDefaultConfig());
    clearAllNotifications();
  });

  afterEach(() => {
    TribeState.setRoom(undefined);
    clearAllNotifications();
  });

  const leadRoom = (): void => {
    enterRoom([makeUser("a", { isLeader: true }), makeUser("b")], {
      state: "LOBBY",
    });
  };

  it("a leader can set up to the limits, infinite too", () => {
    leadRoom();
    expect(setConfig("words", MAX_WORDS)).toBe(true);
    expect(setConfig("words", 0)).toBe(true);
    expect(setConfig("time", MAX_TIME_SECONDS)).toBe(true);
    expect(setConfig("time", 0)).toBe(true);
    expect(messages()).toEqual([]);
  });

  it("refuses more in a room, changing nothing", () => {
    leadRoom();
    const { mode, time, words } = getConfig;
    expect(mode).toBe("time");

    expect(setConfig("words", MAX_WORDS + 1)).toBe(false);
    expect(messages()).toEqual(["Tribe rooms are limited to 100,000 words"]);
    clearAllNotifications();
    expect(setConfig("time", MAX_TIME_SECONDS + 1)).toBe(false);
    expect(messages()).toEqual(["Tribe rooms are limited to 24 hours"]);
    expect(getConfig).toMatchObject({ mode, time, words });
  });

  it("refuses zen mode in a room, changing nothing", () => {
    setConfig("punctuation", true);
    leadRoom();
    expect(setConfig("mode", "zen")).toBe(false);
    expect(messages()).toEqual(["Zen mode isn't available in Tribe rooms"]);
    expect(getConfig).toMatchObject({ mode: "time", punctuation: true });
  });

  it("creating a room from zen mode uses time, the user's own stays", () => {
    expect(setConfig("mode", "zen")).toBe(true);
    expect(getTribeConfig().mode).toBe("time");
    expect(messages()).toEqual([
      "Zen mode isn't available in Tribe rooms, using time mode",
    ]);
    expect(getConfig.mode).toBe("zen");
  });

  it("outside a room there is no limit", () => {
    expect(setConfig("words", MAX_WORDS + 1)).toBe(true);
    expect(setConfig("time", MAX_TIME_SECONDS + 1)).toBe(true);
    expect(messages()).toEqual([]);
  });

  it("creating a room cuts longer tests, the user's own stay", () => {
    setConfig("words", MAX_WORDS + 1);
    setConfig("time", MAX_TIME_SECONDS + 1);

    expect(getTribeConfig()).toMatchObject({
      mode: "time",
      time: MAX_TIME_SECONDS,
      words: MAX_WORDS,
    });
    // only about the mode in use
    expect(messages()).toEqual(["Test cut to fit Tribe's limit of 24 hours"]);
    expect(getConfig.time).toBe(MAX_TIME_SECONDS + 1);
  });
});
