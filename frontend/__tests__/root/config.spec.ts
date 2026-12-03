import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import * as Config from "../../src/ts/config/setters";
import * as Lifecycle from "../../src/ts/config/lifecycle";
import * as Persistence from "../../src/ts/config/persistence";
import * as RemoteConfig from "../../src/ts/config/remote";
import * as ConfigUtils from "../../src/ts/config/utils";
import { __testing } from "../../src/ts/config/testing";
import * as Misc from "../../src/ts/utils/misc";
import * as Env from "../../src/ts/utils/env";
import {
  ConfigKey,
  Config as ConfigType,
  CaretStyleSchema,
} from "@monkeytype/schemas/configs";
import * as ConfigValidation from "../../src/ts/config/validation";
import * as ApeConfig from "../../src/ts/ape/config";
import * as Notifications from "../../src/ts/states/notifications";
import * as EngineState from "../../src/ts/test/engine/state";
import { getConfig as getConfigStore } from "../../src/ts/config/store";
import { createEffect, createRoot } from "solid-js";

const { replaceConfig, getConfig } = __testing;

describe("Config", () => {
  const isDevEnvironmentMock = vi.spyOn(Env, "isDevEnvironment");
  beforeEach(() => {
    isDevEnvironmentMock.mockClear();
    replaceConfig({});
  });

  describe("test with mocks", () => {
    const isConfigValueValidMock = vi.spyOn(
      ConfigValidation,
      "isConfigValueValid",
    );
    const dbSaveConfigMock = vi.spyOn(ApeConfig, "saveConfig");
    const notificationAddMock = vi.spyOn(
      Notifications,
      "showNoticeNotification",
    );
    const miscReloadAfterMock = vi.spyOn(Misc, "reloadAfter");
    const miscTriggerResizeMock = vi.spyOn(Misc, "triggerResize");
    const isTestActiveMock = vi.spyOn(EngineState, "isTestActive");

    const mocks = [
      isConfigValueValidMock,
      dbSaveConfigMock,
      notificationAddMock,
      miscReloadAfterMock,
      miscTriggerResizeMock,
      isTestActiveMock,
    ];

    beforeEach(async () => {
      vi.useFakeTimers();
      mocks.forEach((it) => it.mockClear());

      isConfigValueValidMock.mockReturnValue(true);
      dbSaveConfigMock.mockResolvedValue();
      isTestActiveMock.mockReturnValue(true);

      replaceConfig({});
    });

    afterAll(() => {
      mocks.forEach((it) => it.mockRestore());
      vi.useRealTimers();
    });

    beforeEach(() => isDevEnvironmentMock.mockClear());

    it("should throw if config key in not found in metadata", () => {
      expect(() => {
        Config.setConfig("nonExistentKey" as ConfigKey, true);
      }).toThrow(`Config metadata for key "nonExistentKey" is not defined.`);
    });

    //TODO isBlocked
    it("should fail if config is blocked", () => {
      //GIVEN
      replaceConfig({ tapeMode: "letter" });

      //WHEN / THEN
      expect(Config.setConfig("showAllLines", true)).toBe(false);
    });

    it("should use overrideValue", () => {
      //WHEN
      Config.setConfig("keymapSize", 5);

      //THEN
      expect(getConfig().keymapSize).toEqual(3.5);
    });

    it("fails if config is invalid", () => {
      //GIVEN
      isConfigValueValidMock.mockReturnValue(false);

      //WHEN / THEN
      expect(Config.setConfig("caretStyle", "banana" as any)).toBe(false);
      expect(isConfigValueValidMock).toHaveBeenCalledWith(
        "caret style",
        "banana",
        CaretStyleSchema,
      );
    });

    it("sets overrideConfigs", () => {
      //GIVEN
      replaceConfig({
        confidenceMode: "off",
        freedomMode: false, //already set correctly
        stopOnError: "letter", //should get updated
      });

      //WHEN
      Config.setConfig("confidenceMode", "max");

      //THEN
      expect(getConfig()).toMatchObject({
        confidenceMode: "max",
        freedomMode: false,
        stopOnError: "off",
      });
    });

    it("saves to localstorage if nosave=false", async () => {
      //GIVEN
      replaceConfig({ numbers: false });

      //WHEN
      Config.setConfig("numbers", true);

      //THEN
      //wait for debounce
      await vi.advanceTimersByTimeAsync(2500);

      //save
      expect(dbSaveConfigMock).toHaveBeenCalledWith({ numbers: true });
    });

    it("saves configOverride values to localstorage if nosave=false", async () => {
      //GIVEN
      replaceConfig({});

      //WHEN
      Config.setConfig("minWpmCustomSpeed", 120);

      //THEN
      //wait for debounce
      await vi.advanceTimersByTimeAsync(2500);

      //save
      expect(dbSaveConfigMock).toHaveBeenCalledWith({
        minWpmCustomSpeed: 120,
        minWpm: "custom",
      });
    });

    it("does not save to localstorage if nosave=true", async () => {
      //GIVEN

      replaceConfig({ numbers: false });

      //WHEN
      Config.setConfig("numbers", true, {
        nosave: true,
      });

      //THEN
      //wait for debounce
      await vi.advanceTimersByTimeAsync(2500);

      expect(dbSaveConfigMock).not.toHaveBeenCalled();
    });

    it("triggers resize if property is set", () => {
      ///WHEN
      Config.setConfig("maxLineWidth", 50);

      expect(miscTriggerResizeMock).toHaveBeenCalled();
    });

    it("does not triggers resize if property is not set", () => {
      ///WHEN
      Config.setConfig("startGraphsAtZero", true);

      expect(miscTriggerResizeMock).not.toHaveBeenCalled();
    });

    it("does not triggers resize if property on nosave", () => {
      ///WHEN
      Config.setConfig("maxLineWidth", 50, { nosave: true });

      expect(miscTriggerResizeMock).not.toHaveBeenCalled();
    });

    it("calls afterSet", () => {
      //GIVEN
      replaceConfig({ mode: "time", paceCaret: "pb" });

      //WHEN
      Config.setConfig("mode", "zen");

      //THEN
      expect(notificationAddMock).toHaveBeenCalledWith(
        "Pace caret will not work with zen mode.",
      );
    });

    it("notifies once when a theme pick turns off custom theme and auto switch", () => {
      //GIVEN
      replaceConfig({ customTheme: true, autoSwitchTheme: true });

      //WHEN
      Config.setConfig("theme", "dracula");

      //THEN
      expect(getConfig()).toMatchObject({
        customTheme: false,
        autoSwitchTheme: false,
      });
      expect(notificationAddMock).toHaveBeenCalledExactlyOnceWith(
        "Auto switch theme disabled",
      );
    });

    it("keeps auto switch on when an internal write leaves custom theme off", () => {
      //GIVEN
      replaceConfig({ customTheme: false, autoSwitchTheme: true });

      //WHEN (randomizeTheme)
      Config.setConfig("customTheme", false, { nosave: true });

      //THEN
      expect(getConfig().autoSwitchTheme).toBe(true);
      expect(notificationAddMock).not.toHaveBeenCalled();
    });
  });

  describe("apply", () => {
    it("should fill missing values with defaults", async () => {
      //GIVEN
      replaceConfig({
        mode: "words",
      });
      await Lifecycle.applyConfig({
        numbers: true,
        punctuation: true,
      });
      const config = getConfig();
      expect(config.mode).toBe("time");
      expect(config.numbers).toBe(true);
      expect(config.punctuation).toBe(true);
    });

    describe("should reset to default if setting failed", () => {
      const testCases: {
        display: string;
        value: Partial<ConfigType>;
        expected: Partial<ConfigType>;
      }[] = [
        {
          display: "sanitizes config, remove extra keys",
          value: { mode: "zen", unknownKey: true, unknownArray: [1, 2] } as any,
          expected: { mode: "zen" },
        },
        {
          display: "applies config migration",
          value: { mode: "zen", swapEscAndTab: true } as any,
          expected: { mode: "zen", quickRestart: "esc" },
        },
      ];

      it.each(testCases)("$display", async ({ value, expected }) => {
        await Lifecycle.applyConfig(value);

        const config = getConfig();
        const applied = Object.fromEntries(
          Object.entries(config).filter(([key]) =>
            Object.keys(expected).includes(key),
          ),
        );
        expect(applied).toEqual(expected);
      });
    });

    describe("should apply keys in an order to avoid overrides", () => {
      const testCases: {
        display: string;
        value: Partial<ConfigType>;
        expected: Partial<ConfigType>;
      }[] = [
        {
          display:
            "quote length shouldnt override mode, punctuation and numbers",
          value: {
            punctuation: true,
            numbers: true,
            quoteLength: [0],
            mode: "time",
          },
          expected: {
            punctuation: true,
            numbers: true,
            quoteLength: [0],
            mode: "time",
          },
        },
      ];

      it.each(testCases)("$display", async ({ value, expected }) => {
        await Lifecycle.applyConfig(value);
        const config = getConfig();
        const applied = Object.fromEntries(
          Object.entries(config).filter(([key]) =>
            Object.keys(expected).includes(key),
          ),
        );
        expect(applied).toEqual(expected);
      });
    });

    it("should apply a partial config but keep the rest unchanged", async () => {
      replaceConfig({
        numbers: true,
      });
      await Lifecycle.applyConfig({
        ...ConfigUtils.getConfigChanges(),
        punctuation: true,
      });
      const config = getConfig();
      expect(config.numbers).toBe(true);
    });

    it("should not enable minWpm if not provided", async () => {
      replaceConfig({
        minWpm: "off",
      });
      await Lifecycle.applyConfig({
        minWpmCustomSpeed: 100,
      });
      const config = getConfig();
      expect(config.minWpm).toBe("off");
      expect(config.minWpmCustomSpeed).toEqual(100);
    });

    it("should apply minWpm if part of the full config", async () => {
      replaceConfig({
        minWpm: "off",
      });
      await Lifecycle.applyConfig({
        minWpm: "custom",
        minWpmCustomSpeed: 100,
      });
      const config = getConfig();
      expect(config.minWpm).toBe("custom");
      expect(config.minWpmCustomSpeed).toEqual(100);
    });

    it("should keep the keymap off when applying keymapLayout", async () => {
      replaceConfig({});
      await Lifecycle.applyConfig({
        keymapLayout: "qwerty",
      });
      const config = getConfig();
      expect(config.keymapLayout).toEqual("qwerty");
      expect(config.keymapMode).toEqual("off");
    });
  });
  describe("store writes", () => {
    it("setConfig, including keys set by overrideConfig", () => {
      replaceConfig({ freedomMode: false, confidenceMode: "on" });

      expect(Config.setConfig("freedomMode", true)).toBe(true);

      expect(getConfigStore).toMatchObject({
        freedomMode: true,
        confidenceMode: "off",
      });
    });

    it("applyConfig, including keys reset after a failed set", async () => {
      replaceConfig({ mode: "time" });

      // blocked next to tape mode letter: reset to its default
      await Lifecycle.applyConfig({
        mode: "quote",
        tapeMode: "letter",
        showAllLines: true,
      });

      expect(getConfigStore.mode).toBe("quote");
      expect(getConfigStore.showAllLines).toBe(false);
    });

    it("applyConfig keeps auto switch theme next to a theme", async () => {
      await Lifecycle.applyConfig({
        theme: "dracula",
        customTheme: true,
        autoSwitchTheme: true,
      });
      expect(getConfig().autoSwitchTheme).toBe(true);
    });

    it("setConfig doesn't subscribe the calling effect", () => {
      replaceConfig({ numbers: false });
      let runs = 0;
      const dispose = createRoot((dispose) => {
        createEffect(() => {
          runs++;
          Config.setConfig("numbers", true, { nosave: true });
        });
        return dispose;
      });
      runs = 0;

      Config.setConfig("fontSize", 3, { nosave: true });
      Config.setConfig("mode", "words", { nosave: true });

      expect(runs).toBe(0);
      dispose();
    });

    it("applyConfig runs store effects once", async () => {
      replaceConfig({ mode: "time", punctuation: false, numbers: false });
      const runs: unknown[] = [];
      const dispose = createRoot((dispose) => {
        createEffect(() =>
          runs.push([
            getConfigStore.mode,
            getConfigStore.punctuation,
            getConfigStore.numbers,
          ]),
        );
        return dispose;
      });
      runs.length = 0;

      await Lifecycle.applyConfig({
        mode: "words",
        punctuation: true,
        numbers: true,
      });

      expect(runs).toEqual([["words", true, true]]);
      dispose();
    });
  });

  describe("whole-config reads", () => {
    it("saves a copy, not the live store", () => {
      const saveConfigMock = vi
        .spyOn(ApeConfig, "saveConfig")
        .mockResolvedValue();
      replaceConfig({ quoteLength: [0, 1] });

      Persistence.saveFullConfigToLocalStorage();
      Config.setConfig("quoteLength", [2], { nosave: true });

      const sent = saveConfigMock.mock.calls[0]?.[0] as Partial<ConfigType>;
      expect(sent.quoteLength).toEqual([0, 1]);
      saveConfigMock.mockRestore();
    });

    it("applyFromServer applies only a different config", async () => {
      const applyConfigMock = vi.spyOn(Lifecycle, "applyConfig");
      replaceConfig({ fontSize: 2 });

      await RemoteConfig.applyFromServer(getConfig());
      expect(applyConfigMock).not.toHaveBeenCalled();

      await RemoteConfig.applyFromServer({ ...getConfig(), fontSize: 3 });
      expect(applyConfigMock).toHaveBeenCalledOnce();
      expect(getConfigStore.fontSize).toBe(3);
      applyConfigMock.mockRestore();
    });

    it("getConfigChanges returns the store's changed values", () => {
      replaceConfig({ fontSize: 3, quoteLength: [0, 1] });

      const changes = ConfigUtils.getConfigChanges();

      expect(changes).toMatchObject({ fontSize: 3, quoteLength: [0, 1] });
      // scalars at their default are left out (arrays always count as
      // changed: compared by reference)
      expect(changes).not.toHaveProperty("mode");
      expect(changes).not.toHaveProperty("punctuation");
    });
  });
});
