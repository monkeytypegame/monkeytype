import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { restartTest } = vi.hoisted(() => ({
  restartTest: vi.fn(async () => undefined),
}));
vi.mock("../../src/ts/test/test-logic", () => ({ restartTest }));
vi.mock("../../src/ts/tribe/tribe-socket", () => ({
  default: { out: { room: { updateConfig: vi.fn() } } },
}));

import { getDefaultConfig } from "../../src/ts/constants/default-config";
import { applyConfig } from "../../src/ts/config/lifecycle";
import {
  getOwnConfig,
  holdOwnConfig,
  isOwnConfigHeld,
  releaseOwnConfig,
  saveFullConfigToLocalStorage,
} from "../../src/ts/config/persistence";
import { applyPreset } from "../../src/ts/config/presets";
import { setConfig, toggleFunbox } from "../../src/ts/config/setters";
import { getConfig } from "../../src/ts/config/store";
import * as Presets from "../../src/ts/queries/presets";
import * as UserState from "../../src/ts/queries/user";
import * as TribeState from "../../src/ts/states/tribe";
import * as CustomText from "../../src/ts/test/engine/custom-text";
import {
  setRestartOptions,
  setTestPhase,
} from "../../src/ts/test/engine/state";
import { markTestPageMounted } from "../../src/ts/test/test-page-bridge";
import "../../src/ts/tribe/own-settings";
import { apply } from "../../src/ts/tribe/tribe-config";
import { CLIENT_STATE, type RoomConfig } from "../../src/ts/tribe/types";
import { enterRoom, makeUser } from "../__harness__/tribe-room";

const roomConfig = {
  mode: "words",
  words: 10,
  stopOnError: "word",
  funbox: ["mirror"],
  customText: {
    text: ["room", "text"],
    mode: "repeat",
    limit: { mode: "word", value: 2 },
    pipeDelimiter: false,
  },
} as unknown as RoomConfig;

/** What a reload would load. */
function saved(key: string): unknown {
  return JSON.parse(localStorage.getItem(key) ?? "null") as unknown;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

function connect(): void {
  holdOwnConfig();
  setConfig("timerStyle", "mini", { nosave: true });
  TribeState.setClientState(CLIENT_STATE.CONNECTED);
}

async function join(isLeader = false): Promise<void> {
  enterRoom([makeUser("a", { isLeader }), makeUser("b")], { state: "LOBBY" });
  TribeState.setClientState(CLIENT_STATE.IN_ROOM);
  await apply(roomConfig);
}

async function leave(): Promise<void> {
  TribeState.setRoom(undefined);
  TribeState.setClientState(CLIENT_STATE.CONNECTED);
  await settle();
}

async function disconnect(): Promise<void> {
  TribeState.setRoom(undefined);
  TribeState.setClientState(CLIENT_STATE.DISCONNECTED);
  await settle();
}

function expectOwnSettings(): void {
  expect(getConfig).toMatchObject({
    mode: "time",
    time: 60,
    words: 50,
    stopOnError: "off",
    confidenceMode: "on",
    funbox: [],
  });
  expect(CustomText.getText()).toEqual(["my", "text"]);
}

describe("own settings in tribe", () => {
  let page: AbortController;

  beforeEach(async () => {
    page = new AbortController();
    await applyConfig({
      ...getDefaultConfig(),
      mode: "time",
      time: 60,
      confidenceMode: "on",
      timerStyle: "bar",
    });
    saveFullConfigToLocalStorage(true);
    CustomText.setText(["my", "text"]);
    restartTest.mockClear();
  });

  afterEach(async () => {
    page.abort();
    setTestPhase("idle");
    setRestartOptions({ withSameWordset: false, noAnim: false });
    await disconnect();
    releaseOwnConfig();
  });

  it("saves the user's settings, not the room's, on a change in a room", async () => {
    connect();
    await join();
    expect(getConfig).toMatchObject({
      mode: "words",
      stopOnError: "word",
      confidenceMode: "off",
    });
    expect(CustomText.getText()).toEqual(["room", "text"]);

    setConfig("theme", "dracula");

    expect(saved("config")).toMatchObject({
      theme: "dracula",
      mode: "time",
      time: 60,
      stopOnError: "off",
      confidenceMode: "on",
      funbox: [],
      timerStyle: "bar",
    });
    expect(saved("customTextSettings")).toMatchObject({
      text: ["my", "text"],
    });
  });

  it("gives them back on leaving, with what they changed", async () => {
    connect();
    await join();
    setConfig("theme", "dracula");
    await leave();

    expectOwnSettings();
    expect(getConfig.theme).toBe("dracula");
    // still in Tribe
    expect(getConfig.timerStyle).toBe("mini");

    await disconnect();
    expect(getConfig.timerStyle).toBe("bar");
    expect(isOwnConfigHeld()).toBe(false);
  });

  it("rolls a leader's changes back too", async () => {
    connect();
    await join(true);
    setConfig("time", 30);
    setConfig("stopOnError", "letter");
    toggleFunbox("mirror");
    CustomText.setText(["leader", "text"]);
    expect(getConfig).toMatchObject({ mode: "time", time: 30, funbox: [] });

    expect(saved("config")).toMatchObject({
      time: 60,
      stopOnError: "off",
      confidenceMode: "on",
    });
    await leave();
    expectOwnSettings();
  });

  it("keeps a timer style the user picks in Tribe", async () => {
    connect();
    setConfig("timerStyle", "text");
    await join();
    await leave();
    expect(getConfig.timerStyle).toBe("text");
    await disconnect();
    expect(getConfig.timerStyle).toBe("text");
  });

  it("disconnected mid-race: waits for the test and its result", async () => {
    connect();
    await join();
    markTestPageMounted(page.signal);
    setTestPhase("active");
    await disconnect();
    expect(getConfig.mode).toBe("words");

    // still saves the user's
    setConfig("theme", "dracula");
    expect(saved("config")).toMatchObject({ theme: "dracula", mode: "time" });

    setTestPhase("finished");
    await settle();
    expect(getConfig.mode).toBe("words");
    expect(restartTest).not.toHaveBeenCalled();

    setTestPhase("restarting");
    await settle();
    expectOwnSettings();
    expect(restartTest).toHaveBeenCalledWith({ settingsChanged: true });
  });

  it("restores on leaving the test page, or after a repeat of the test", async () => {
    connect();
    await join();
    markTestPageMounted(page.signal);
    setTestPhase("finished");
    await disconnect();

    setRestartOptions({ withSameWordset: true, noAnim: false });
    setTestPhase("restarting");
    setTestPhase("idle");
    await settle();
    expect(getConfig.mode).toBe("words");

    page.abort();
    await settle();
    expectOwnSettings();
  });

  it("goes from one room to the next without losing them", async () => {
    connect();
    await join();
    markTestPageMounted(page.signal);
    setTestPhase("finished");
    // queue again, from the result
    TribeState.setRoom(undefined);
    await join();
    expect(getConfig.mode).toBe("words");
    page.abort();
    await leave();
    expectOwnSettings();
  });

  it("a config replaced in a room (sign in, import) is what comes back", async () => {
    connect();
    await join();
    await applyConfig({ ...getDefaultConfig(), mode: "words", words: 25 });
    saveFullConfigToLocalStorage(true);
    expect(saved("config")).toMatchObject({ mode: "words", words: 25 });
    expect(getOwnConfig().words).toBe(25);
    await leave();
    expect(getConfig).toMatchObject({ mode: "words", words: 25 });
  });

  it.each([true, false])(
    "a leader's preset in a room (partial: %s) keeps their test settings",
    async (partial) => {
      vi.spyOn(UserState, "getUserData").mockReturnValue({} as never);
      vi.spyOn(Presets, "getPreset").mockReturnValue({
        _id: "id",
        name: "preset",
        config: { mode: "time", time: 15, theme: "dracula" },
        ...(partial ? { settingGroups: ["test", "theme"] } : {}),
      } as never);
      connect();
      await join(true);
      await applyPreset("id");
      expect(getConfig).toMatchObject({ time: 15, theme: "dracula" });
      expect(saved("config")).toMatchObject({ time: 60, theme: "dracula" });
      await leave();
      expect(getConfig).toMatchObject({
        mode: "time",
        time: 60,
        theme: "dracula",
      });
    },
  );
});
