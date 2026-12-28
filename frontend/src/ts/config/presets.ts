import { getUserData } from "../queries/user";
import { getConfigSnapshot } from "../config/store";
import { applyConfig } from "../config/lifecycle";
import { showSuccessNotification } from "../states/notifications";
import * as TestLogic from "../test/test-logic";
import { setActiveTags } from "../queries/tags";
import {
  getOwnConfig,
  saveFullConfigToLocalStorage,
  setOwnConfig,
} from "../config/persistence";
import { configMetadata } from "../config/metadata";
import { migrateConfig } from "../config/utils";
import { getRoom } from "../states/tribe";
import { typedKeys } from "@monkeytype/util/objects";
import { type Config, type PartialConfig } from "@monkeytype/schemas/configs";
import { getPreset, type Preset } from "../queries/presets";

export async function applyPreset(_id: string): Promise<void> {
  const userData = getUserData();
  if (!userData) return;

  const presetToApply = getPreset(_id);
  if (presetToApply === undefined) {
    return;
  }

  // applyConfig doesn't mutate its input
  const config = presetToApply.config as PartialConfig;
  const ownConfig = getOwnConfig();
  if (isPartialPreset(presetToApply)) {
    await applyConfig({
      ...getConfigSnapshot(),
      ...config,
    });
  } else {
    await applyConfig(config);
  }

  setOwnConfig(
    withoutRoomSettings(
      isPartialPreset(presetToApply)
        ? { ...ownConfig, ...config }
        : migrateConfig(config),
      ownConfig,
    ),
  );

  if (
    !isPartialPreset(presetToApply) ||
    presetToApply.settingGroups?.includes("behavior")
  ) {
    setActiveTags(presetToApply.config.tags ?? []);
  }
  void TestLogic.restartTest();
  showSuccessNotification("Preset applied", { durationMs: 2000 });
  saveFullConfigToLocalStorage();
}

/**
 * In a tribe room a preset's test settings are for the room (its leader's
 * change): the user's own stay as they were.
 */
function withoutRoomSettings(config: Config, ownConfig: Config): Config {
  if (getRoom() === undefined) return config;
  const roomSettings = typedKeys(configMetadata)
    .filter((key) => configMetadata[key].tribeBlocked === true)
    .map((key) => [key, ownConfig[key]]);
  return { ...config, ...Object.fromEntries(roomSettings) } as Config;
}

function isPartialPreset(preset: Preset): boolean {
  return preset.settingGroups !== undefined && preset.settingGroups !== null;
}
