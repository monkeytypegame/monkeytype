import { Config as ConfigSchema } from "@monkeytype/schemas/configs";
import { saveConfig } from "../ape/config";
import { setAccountButtonSpinner } from "../states/header";
import { getConfigSnapshot } from "./store";
import * as ConfigSchemas from "@monkeytype/schemas/configs";
import { getDefaultConfig } from "../constants/default-config";
import { migrateConfig } from "./utils";
import { LocalStorageWithSchema } from "../utils/local-storage-with-schema";
import { isObject } from "../utils/misc";
import { debounce } from "throttle-debounce";

let configToSend: Partial<ConfigSchemas.Config> = {};

export const configLS = new LocalStorageWithSchema({
  key: "config",
  schema: ConfigSchemas.ConfigSchema,
  fallback: getDefaultConfig(),
  migrate: (value, _issues) => {
    if (!isObject(value)) {
      return getDefaultConfig();
    }
    //todo maybe send a full config to db so that it removes legacy values
    return migrateConfig(value);
  },
});

// In Tribe the config in use isn't all the user's: a room sets its own test
// settings, which change others too (stop on error turns confidence mode off).
// The user's own config is kept here meanwhile: it's what gets saved, and what
// they get back after. Undefined outside Tribe
let ownConfig: ConfigSchema | undefined;

/** Keeps the user's saved config apart from the one in use, until released. */
export function holdOwnConfig(): void {
  ownConfig ??= configLS.get();
}

export function releaseOwnConfig(): void {
  ownConfig = undefined;
}

export function isOwnConfigHeld(): boolean {
  return ownConfig !== undefined;
}

/** The user's own config: the one in use, except in Tribe. A copy. */
export function getOwnConfig(): ConfigSchema {
  return ownConfig !== undefined
    ? structuredClone(ownConfig)
    : getConfigSnapshot();
}

/** The user replaced their whole config (import, reset, sign in, preset). */
export function setOwnConfig(config: ConfigSchema): void {
  if (ownConfig !== undefined) ownConfig = structuredClone(config);
}

export function saveToLocalStorage(
  key: keyof ConfigSchema,
  nosave = false,
  noDbCheck = false,
): void {
  if (nosave) return;
  const config = getConfigSnapshot();
  if (ownConfig !== undefined) {
    //@ts-expect-error the value is of the key's type
    ownConfig[key] = config[key];
  }
  configLS.set(ownConfig ?? config);
  if (!noDbCheck) {
    //@ts-expect-error this is fine
    configToSend[key] = config[key];
    saveToDatabase();
  }
}

export function saveFullConfigToLocalStorage(noDbCheck = false): void {
  console.log("saving full config to localStorage");
  const config = getOwnConfig();
  configLS.set(config);
  if (!noDbCheck) {
    setAccountButtonSpinner(true);
    void saveConfig(config).finally(() => {
      setAccountButtonSpinner(false);
    });
  }
}

const saveToDatabase = debounce(1000, () => {
  if (Object.keys(configToSend).length > 0) {
    setAccountButtonSpinner(true);
    void saveConfig(configToSend).finally(() => {
      setAccountButtonSpinner(false);
    });
  }
  configToSend = {};
});

export function resetPendingConfigSync(
  newConfigToSend: Partial<ConfigSchemas.Config>,
): void {
  configToSend = newConfigToSend;
}
