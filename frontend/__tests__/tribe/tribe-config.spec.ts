import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/ts/tribe/tribe-socket", () => ({
  default: { out: { room: { updateConfig: vi.fn() } } },
}));

import type { Config } from "@monkeytype/schemas/configs";
import { applyConfig } from "../../src/ts/config/lifecycle";
import { getDefaultConfig } from "../../src/ts/constants/default-config";
import * as TribeState from "../../src/ts/states/tribe";
import * as CustomText from "../../src/ts/test/engine/custom-text";
import { apply, getTribeConfig } from "../../src/ts/tribe/tribe-config";
import type { RoomConfig } from "../../src/ts/tribe/types";
import { enterRoom, makeUser } from "../__harness__/tribe-room";

type CustomTextSettings = ReturnType<typeof CustomText.getData>;

/** The leader's room config, built from these settings outside a room. */
async function leaderRoomConfig(
  config: Partial<Config>,
  customText?: Partial<CustomTextSettings>,
): Promise<RoomConfig> {
  TribeState.setRoom(undefined);
  await applyConfig({ ...getDefaultConfig(), ...config });
  if (customText?.text !== undefined) CustomText.setText(customText.text);
  if (customText?.mode !== undefined) CustomText.setMode(customText.mode);
  if (customText?.limit !== undefined) {
    CustomText.setLimitMode(customText.limit.mode);
    CustomText.setLimitValue(customText.limit.value);
  }
  if (customText?.pipeDelimiter !== undefined) {
    CustomText.setPipeDelimiter(customText.pipeDelimiter);
  }
  return structuredClone(getTribeConfig());
}

/** Another player, on their own settings, joins and applies the room's. */
async function otherPlayerApplies(room: RoomConfig): Promise<RoomConfig> {
  TribeState.setRoom(undefined);
  await applyConfig(getDefaultConfig());
  CustomText.setText(["own", "text"]);
  CustomText.setMode("random");
  CustomText.setLimitMode("word");
  CustomText.setLimitValue(7);
  CustomText.setPipeDelimiter(false);
  enterRoom([makeUser("a"), makeUser("leader", { isLeader: true })], {
    state: "LOBBY",
  });
  await apply(room);
  return structuredClone(getTribeConfig());
}

afterEach(() => {
  TribeState.setRoom(undefined);
});

describe("room config round trip", () => {
  // what another player sends back with a result must be the room's config
  const cases: {
    name: string;
    config: Partial<Config>;
    customText?: Partial<CustomTextSettings>;
  }[] = [
    { name: "time", config: { mode: "time", time: 15 } },
    { name: "infinite time", config: { mode: "time", time: 0 } },
    { name: "words", config: { mode: "words", words: 100 } },
    {
      name: "quote, several lengths",
      config: { mode: "quote", quoteLength: [2, 0] },
    },
    {
      name: "quote, any length",
      config: { mode: "quote", quoteLength: [0, 1, 2, 3] },
    },
    {
      name: "punctuation and numbers",
      config: { mode: "words", punctuation: true, numbers: true },
    },
    { name: "funboxes", config: { funbox: ["mirror", "nospace"] } },
    {
      name: "funboxes, other order",
      config: { funbox: ["nospace", "mirror"] },
    },
    {
      name: "polyglot",
      config: {
        funbox: ["polyglot"],
        customPolyglot: ["spanish", "english", "french"],
      },
    },
    {
      name: "layoutfluid",
      config: {
        funbox: ["layoutfluid"],
        customLayoutfluid: ["dvorak", "qwerty", "colemak"],
      },
    },
    {
      name: "min wpm, acc and burst",
      config: {
        minWpm: "custom",
        minWpmCustomSpeed: 70,
        minAcc: "custom",
        minAccCustom: 95,
        minBurst: "fixed",
        minBurstCustomSpeed: 90,
      },
    },
    { name: "stop on error", config: { stopOnError: "word" } },
    {
      name: "custom text, repeat, time limit",
      config: { mode: "custom" },
      customText: {
        text: ["the", "quick", "brown", "fox"],
        mode: "repeat",
        limit: { mode: "time", value: 60 },
        pipeDelimiter: false,
      },
    },
    {
      name: "custom text, pipe delimited sections",
      config: { mode: "custom" },
      customText: {
        text: ["one two", "three", "four five six"],
        mode: "shuffle",
        limit: { mode: "section", value: 3 },
        pipeDelimiter: true,
      },
    },
  ];

  for (const { name, config, customText } of cases) {
    it(name, async () => {
      const room = await leaderRoomConfig(config, customText);
      expect(await otherPlayerApplies(room)).toEqual(room);
    });
  }
});
