import { z } from "zod";

import { getRoom } from "../../states/tribe";
import TribeSocket from "../../tribe/tribe-socket";
import { TribeModeConfig } from "../../tribe/types";
import { Command, CommandsSubgroup, withValidation } from "../types";

// The room's tribe mode: a room setting, sent to the server, never written to
// the user config. Opened from the lobby's room config (leader only)

const defaultFirstToConfig: TribeModeConfig = {
  firstTo: 3,
  secondsBetweenRace: 10,
};

const secondsBetweenRacePresets = [3, 5, 10, 15, 30, 60];

function getFirstToConfig(): TribeModeConfig | undefined {
  const tribeMode = getRoom()?.tribeMode;
  return tribeMode?.mode === "firstTo" ? tribeMode.config : undefined;
}

function updateFirstToConfig(config: Partial<TribeModeConfig>): void {
  const current = getFirstToConfig();
  if (current === undefined) return;
  TribeSocket.out.room.updateTribeMode({
    mode: "firstTo",
    config: { ...current, ...config },
  });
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

export const secondsBetweenRaceSubgroup: CommandsSubgroup = {
  title: "Seconds between races...",
  list: [
    ...secondsBetweenRacePresets.map((seconds): Command => ({
      id: `setTribeSecondsBetweenRace${seconds}`,
      display: `${seconds}`,
      active: () => getFirstToConfig()?.secondsBetweenRace === seconds,
      exec: (): void => {
        updateFirstToConfig({ secondsBetweenRace: seconds });
      },
    })),
    withValidation({
      id: "setTribeSecondsBetweenRaceCustom",
      display: "custom...",
      input: true,
      active: () => {
        const seconds = getFirstToConfig()?.secondsBetweenRace;
        return (
          seconds !== undefined && !secondsBetweenRacePresets.includes(seconds)
        );
      },
      defaultValue: () => `${getFirstToConfig()?.secondsBetweenRace ?? ""}`,
      inputValueConvert: (val: string) => Number(val),
      validation: {
        schema: z.number().int().min(3).max(60),
      },
      exec: ({ input }): void => {
        if (input === undefined) return;
        updateFirstToConfig({ secondsBetweenRace: input });
      },
    }),
  ],
};
