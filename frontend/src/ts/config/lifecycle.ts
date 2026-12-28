import * as ConfigSchemas from "@monkeytype/schemas/configs";
import { parseWithSchema as parseJsonWithSchema } from "@monkeytype/util/json";
import {
  showSuccessNotification,
  showErrorNotification,
} from "../states/notifications";
import {
  configLS,
  isOwnConfigHeld,
  saveToLocalStorage,
  saveFullConfigToLocalStorage,
  setOwnConfig,
} from "./persistence";
import { setFullConfigStore } from "./store";
import { getDefaultConfig } from "../constants/default-config";
import { migrateConfig } from "./utils";
import { setConfig } from "./setters";
import { deleteConfig } from "../ape/config";
import { typedKeys } from "@monkeytype/util/objects";
import { batch } from "solid-js";

export async function applyConfigFromJson(json: string): Promise<void> {
  try {
    const parsedConfig = parseJsonWithSchema(
      json,
      ConfigSchemas.PartialConfigSchema.strip(),
      {
        migrate: (value) => {
          if (Array.isArray(value)) {
            throw new Error("Invalid config");
          }
          return migrateConfig(value);
        },
      },
    );
    await applyConfig(parsedConfig);
    saveFullConfigToLocalStorage();
    showSuccessNotification("Done");
  } catch (e) {
    console.error(e);
    showErrorNotification("Failed to import settings", { error: e });
  }
}

export async function loadFromLocalStorage(): Promise<void> {
  console.log("loading localStorage config");
  const newConfig = configLS.get();
  if (newConfig === undefined) {
    await resetConfig();
  } else {
    await applyConfig(newConfig);
    saveFullConfigToLocalStorage(true);
  }
}

const lastConfigsToApply: Set<keyof ConfigSchemas.Config> = new Set([
  "keymapMode",
  "minWpm",
  "minAcc",
  "minBurst",
  "paceCaret",
  "quoteLength", //quote length sets mode,
  "words",
  "time",
  "mode", // mode sets punctuation and numbers
  "numbers",
  "punctuation",
  "funbox",
  "autoSwitchTheme", // theme, customTheme and customThemeColors disable it
]);

export async function applyConfig(
  partialConfig: Partial<ConfigSchemas.Config>,
  options: {
    tribeOverride?: boolean;
  } = {},
): Promise<void> {
  if (partialConfig === undefined || partialConfig === null) return;

  //migrate old values if needed, remove additional keys and merge with default config
  const fullConfig: ConfigSchemas.Config = migrateConfig(partialConfig);

  // the user's whole config, unless a tribe room's
  if (!(options.tribeOverride ?? false)) setOwnConfig(fullConfig);

  const configKeysToReset: (keyof ConfigSchemas.Config)[] = [];

  // batch so store effects run once, after the whole config is applied
  batch(() => {
    setFullConfigStore(getDefaultConfig());

    const firstKeys = typedKeys(fullConfig).filter(
      (key) => !lastConfigsToApply.has(key),
    );

    for (const configKey of [...firstKeys, ...lastConfigsToApply]) {
      const configValue = fullConfig[configKey];

      const set = setConfig(configKey, configValue, {
        nosave: true,
        tribeOverride: options.tribeOverride ?? false,
      });

      if (!set) {
        configKeysToReset.push(configKey);
      }
    }
  });

  // held: what gets saved isn't the config in use
  if (isOwnConfigHeld()) return;
  for (const key of configKeysToReset) {
    saveToLocalStorage(key);
  }
}

export async function resetConfig(): Promise<void> {
  await applyConfig(getDefaultConfig());
  await deleteConfig();
  saveFullConfigToLocalStorage(true);
}
