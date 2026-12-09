import { z } from "zod";

import { getRoom } from "../../states/tribe";
import TribeSocket from "../../tribe/tribe-socket";
import {
  TribeHealthConfig,
  TribeMode,
  TribeModeConfig,
} from "../../tribe/types";
import { Command, CommandsSubgroup, withValidation } from "../types";

// The room's tribe mode: a room setting, sent to the server, never written to
// the user config. Opened from the lobby's room config (leader only)

const defaultFirstToConfig: TribeModeConfig = {
  firstTo: 3,
  secondsBetweenRace: 5,
};

const defaultHealthConfig: TribeHealthConfig = {
  health: 500,
  multiplier: 1,
  raceMultiplier: 0.1,
  secondsBetweenRace: 5,
};

const secondsBetweenRacePresets = [3, 5, 10, 15, 30, 60];
const healthPresets = [250, 500, 1000, 2000];
const multiplierPresets = [0.5, 1, 2];
const raceMultiplierPresets = [0, 0.1, 0.25, 0.5];

type MatchTribeMode = Exclude<TribeMode, { mode: "single" }>;

/** The room's tribe mode, when it plays matches. */
function getMatchTribeMode(): MatchTribeMode | undefined {
  const tribeMode = getRoom()?.tribeMode;
  return tribeMode === undefined || tribeMode.mode === "single"
    ? undefined
    : tribeMode;
}

function getFirstToConfig(): TribeModeConfig | undefined {
  const tribeMode = getRoom()?.tribeMode;
  return tribeMode?.mode === "firstTo" ? tribeMode.config : undefined;
}

function getHealthConfig(): TribeHealthConfig | undefined {
  const tribeMode = getRoom()?.tribeMode;
  return tribeMode?.mode === "health" ? tribeMode.config : undefined;
}

function updateFirstToConfig(config: Partial<TribeModeConfig>): void {
  const current = getFirstToConfig();
  if (current === undefined) return;
  TribeSocket.out.room.updateTribeMode({
    mode: "firstTo",
    config: { ...current, ...config },
  });
}

function updateHealthConfig(config: Partial<TribeHealthConfig>): void {
  const current = getHealthConfig();
  if (current === undefined) return;
  TribeSocket.out.room.updateTribeMode({
    mode: "health",
    config: { ...current, ...config },
  });
}

/** Seconds between races: shared by every mode that plays matches. */
function updateSecondsBetweenRace(secondsBetweenRace: number): void {
  const tribeMode = getMatchTribeMode();
  if (tribeMode?.mode === "firstTo") {
    updateFirstToConfig({ secondsBetweenRace });
  } else if (tribeMode?.mode === "health") {
    updateHealthConfig({ secondsBetweenRace });
  }
}

/**
 * Presets plus a custom value for one number of a tribe mode config.
 */
function presetsSubgroup(options: {
  title: string;
  idPrefix: string;
  presets: number[];
  get: () => number | undefined;
  set: (value: number) => void;
  schema: z.ZodNumber;
}): CommandsSubgroup {
  return {
    title: options.title,
    list: [
      ...options.presets.map((value): Command => ({
        id: `${options.idPrefix}${value}`,
        display: `${value}`,
        active: () => options.get() === value,
        exec: (): void => {
          options.set(value);
        },
      })),
      withValidation({
        id: `${options.idPrefix}Custom`,
        display: "custom...",
        input: true,
        active: () => {
          const value = options.get();
          return value !== undefined && !options.presets.includes(value);
        },
        defaultValue: () => `${options.get() ?? ""}`,
        inputValueConvert: (val: string) => Number(val),
        validation: {
          schema: options.schema,
        },
        exec: ({ input }): void => {
          if (input === undefined) return;
          options.set(input);
        },
      }),
    ],
  };
}

export const tribeModeSubgroup: CommandsSubgroup = {
  title: "Tribe mode...",
  list: [
    {
      id: "setTribeModeSingle",
      display: "single",
      active: () => getRoom()?.tribeMode.mode === "single",
      exec: (): void => {
        TribeSocket.out.room.updateTribeMode({ mode: "single" });
      },
    },
    {
      id: "setTribeModeFirstTo",
      display: "first to",
      active: () => getRoom()?.tribeMode.mode === "firstTo",
      exec: (): void => {
        TribeSocket.out.room.updateTribeMode({
          mode: "firstTo",
          config: getFirstToConfig() ?? defaultFirstToConfig,
        });
      },
    },
    {
      id: "setTribeModeHealth",
      display: "health",
      active: () => getRoom()?.tribeMode.mode === "health",
      exec: (): void => {
        TribeSocket.out.room.updateTribeMode({
          mode: "health",
          config: getHealthConfig() ?? defaultHealthConfig,
        });
      },
    },
  ],
};

export const firstToSubgroup: CommandsSubgroup = {
  title: "First to...",
  list: Array.from({ length: 9 }, (_, i) => i + 2).map((firstTo): Command => ({
    id: `setTribeFirstTo${firstTo}`,
    display: `${firstTo}`,
    active: () => getFirstToConfig()?.firstTo === firstTo,
    exec: (): void => {
      updateFirstToConfig({ firstTo });
    },
  })),
};

export const secondsBetweenRaceSubgroup = presetsSubgroup({
  title: "Seconds between races...",
  idPrefix: "setTribeSecondsBetweenRace",
  presets: secondsBetweenRacePresets,
  get: () => getMatchTribeMode()?.config.secondsBetweenRace,
  set: updateSecondsBetweenRace,
  schema: z.number().int().min(3).max(60),
});

export const healthSubgroup = presetsSubgroup({
  title: "Health...",
  idPrefix: "setTribeHealth",
  presets: healthPresets,
  get: () => getHealthConfig()?.health,
  set: (health) => updateHealthConfig({ health }),
  schema: z.number().int().min(100).max(5000),
});

export const healthMultiplierSubgroup = presetsSubgroup({
  title: "Damage multiplier...",
  idPrefix: "setTribeHealthMultiplier",
  presets: multiplierPresets,
  get: () => getHealthConfig()?.multiplier,
  set: (multiplier) => updateHealthConfig({ multiplier }),
  schema: z.number().min(0.1).max(10),
});

export const healthRaceMultiplierSubgroup = presetsSubgroup({
  title: "Race multiplier...",
  idPrefix: "setTribeHealthRaceMultiplier",
  presets: raceMultiplierPresets,
  get: () => getHealthConfig()?.raceMultiplier,
  set: (raceMultiplier) => updateHealthConfig({ raceMultiplier }),
  schema: z.number().min(0).max(1),
});
