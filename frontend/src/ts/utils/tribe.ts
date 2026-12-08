import { Configuration } from "@monkeytype/schemas/configuration";
import { envConfig } from "virtual:env-config";
import { configurationPromise, get } from "../ape/server-configuration";

export type TribeMode = "disabled" | "enabled" | "enabled_stealth";

/** The tribe mode `config` sets (forced on by the env config). */
export function getTribeModeFrom(config: Configuration | undefined): TribeMode {
  if (envConfig.forceTribe) return "enabled";
  return config?.tribe?.mode ?? "disabled";
}

export function getTribeMode(): TribeMode {
  return getTribeModeFrom(get());
}

export async function getAwaitedTribeMode(): Promise<TribeMode> {
  if (envConfig.forceTribe) return "enabled";
  try {
    await configurationPromise;
    return getTribeMode();
  } catch {
    return "disabled";
  }
}
