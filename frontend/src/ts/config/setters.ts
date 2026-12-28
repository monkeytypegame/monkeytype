import * as ConfigSchemas from "@monkeytype/schemas/configs";
import { ZodType as ZodSchema } from "zod";
import { saveToLocalStorage } from "../config/persistence";
import { showNoticeNotification } from "../states/notifications";
import {
  canSetConfigWithCurrentFunboxes,
  canSetFunboxWithConfig,
  getFunboxUnsupportedReason,
} from "./funbox-validation";
import { triggerResize, escapeHTML } from "../utils/misc";
import { camelCaseToWords, capitalizeFirstLetter } from "../utils/strings";
import { changeRequiresRestart, configMetadata } from "./metadata";
import { getConfig, setConfigStore } from "./store";
import { isConfigValueValid } from "./validation";
import { FunboxName } from "@monkeytype/schemas/configs";
import { getExceededLimit } from "../tribe/config-limits";
import * as TribeConfigCheck from "../tribe/tribe-config-check";
import { getRoom } from "../states/tribe";
import * as TribeConfigSyncEvent from "../observables/tribe-config-sync-event";
import { typedKeys } from "@monkeytype/util/objects";
import { isTestActive } from "../test/engine/state";
import { untrack } from "solid-js";

// Writes read the store to validate: untracked, so a write from inside an
// effect or memo doesn't subscribe it to the keys the checks read
export function setConfig<T extends keyof ConfigSchemas.Config>(
  key: T,
  value: ConfigSchemas.Config[T],
  options?: {
    nosave?: boolean;
    tribeOverride?: boolean;
  },
): boolean {
  return untrack(() => setConfigUntracked(key, value, options));
}

function setConfigUntracked<T extends keyof ConfigSchemas.Config>(
  key: T,
  value: ConfigSchemas.Config[T],
  options?: {
    nosave?: boolean;
    tribeOverride?: boolean;
  },
): boolean {
  const metadata = configMetadata[key];
  if (metadata === undefined) {
    throw new Error(`Config metadata for key "${key}" is not defined.`);
  }

  if (metadata.overrideValue) {
    value = metadata.overrideValue({
      value,
      currentValue: getConfig[key],
      currentConfig: getConfig,
    });
  }

  if (
    changeRequiresRestart(key, getConfig) &&
    isTestActive() &&
    getConfig.funbox.includes("no_quit")
  ) {
    showNoticeNotification(
      "No quit funbox is active. Please finish the test.",
      {
        important: true,
      },
    );
    console.warn(
      `Could not set config key "${key}" with value "${JSON.stringify(
        value,
      )}" - no quit funbox active.`,
    );
    return false;
  }

  if (
    metadata.tribeBlocked &&
    !TribeConfigCheck.canChangeConfig(options?.tribeOverride ?? false)
  ) {
    console.warn(
      `Could not set config key "${key}" with value "${JSON.stringify(
        value,
      )}" - tribe config change not allowed.`,
    );
    return false;
  }

  // the tribe server disconnects a leader who sends more
  const exceededLimit =
    getRoom() !== undefined ? getExceededLimit(key, value) : undefined;
  if (exceededLimit !== undefined) {
    showNoticeNotification(`Tribe rooms are limited to ${exceededLimit}`);
    console.warn(
      `Could not set config key "${key}" with value "${JSON.stringify(
        value,
      )}" - over the tribe limit.`,
    );
    return false;
  }

  // the tribe server has no zen mode, same
  if (getRoom() !== undefined && key === "mode" && value === "zen") {
    showNoticeNotification("Zen mode isn't available in Tribe rooms");
    console.warn(`Could not set config key "mode" to "zen" - in a tribe room.`);
    return false;
  }

  if (metadata.isBlocked?.({ value, currentConfig: getConfig })) {
    console.warn(
      `Could not set config key "${key}" with value "${JSON.stringify(
        value,
      )}" - blocked.`,
    );
    return false;
  }

  const schema = ConfigSchemas.ConfigSchema.shape[key] as ZodSchema;

  if (!isConfigValueValid(metadata.displayString ?? key, value, schema)) {
    console.warn(
      `Could not set config key "${key}" with value "${JSON.stringify(
        value,
      )}" - invalid value.`,
    );
    return false;
  }

  if (!canSetConfigWithCurrentFunboxes(key, value, getConfig.funbox)) {
    if (key === "words" || key === "time") {
      showNoticeNotification("Active funboxes do not support infinite tests");
    } else {
      showNoticeNotification(
        `You can't set ${camelCaseToWords(
          key,
        )} to ${String(value)} with currently active funboxes.`,
        { durationMs: 5000 },
      );
    }
    console.warn(
      `Could not set config key "${key}" with value "${JSON.stringify(
        value,
      )}" - funbox conflict.`,
    );
    return false;
  }

  // a leader's change to the room's settings isn't their own: never saved
  const nosave =
    (options?.nosave ?? false) ||
    (metadata.tribeBlocked === true && getRoom() !== undefined);

  if (metadata.overrideConfig) {
    const targetConfig = metadata.overrideConfig({
      value,
      currentConfig: getConfig,
    });

    for (const targetKey of typedKeys(targetConfig)) {
      const targetValue = targetConfig[
        targetKey
      ] as ConfigSchemas.Config[keyof typeof configMetadata];

      if (getConfig[targetKey] === targetValue) {
        continue; // no need to set if the value is already the same
      }

      const set = setConfig(targetKey, targetValue, {
        ...options,
        nosave,
      });
      if (!set) {
        throw new Error(
          `Failed to set config key "${targetKey}" with value "${targetValue}" for ${metadata.displayString} config override.`,
        );
      }
    }
  }

  setConfigStore(key, value);
  saveToLocalStorage(key, nosave);
  if (!options?.tribeOverride && metadata.tribeBlocked) {
    TribeConfigSyncEvent.dispatch();
  }

  if (metadata.triggerResize && !options?.nosave) {
    triggerResize();
  }

  metadata.afterSet?.({
    nosave,
    currentConfig: getConfig,
  });
  return true;
}

export function setQuoteLengthAll(nosave?: boolean): boolean {
  return setConfig("quoteLength", [0, 1, 2, 3], {
    nosave,
  });
}

export function toggleFunbox(
  funbox: FunboxName,
  nosave?: boolean,
  tribeOverride = false,
): boolean {
  return untrack(() => toggleFunboxUntracked(funbox, nosave, tribeOverride));
}

function toggleFunboxUntracked(
  funbox: FunboxName,
  nosave: boolean | undefined,
  tribeOverride: boolean,
): boolean {
  if (isTestActive() && getConfig.funbox.includes("no_quit")) {
    showNoticeNotification(
      "No quit funbox is active. Please finish the test.",
      {
        important: true,
      },
    );
    return false;
  }

  const unsupportedReason = getConfig.funbox.includes(funbox)
    ? undefined
    : getFunboxUnsupportedReason(funbox);
  if (unsupportedReason !== undefined) {
    showNoticeNotification(unsupportedReason, { durationMs: 5000 });
    return false;
  }

  const funboxCheck = canSetFunboxWithConfig(funbox, getConfig);
  if (!funboxCheck.ok) {
    const errorStrings = funboxCheck.errors.map(
      (e) =>
        `${capitalizeFirstLetter(
          camelCaseToWords(e.key),
        )} cannot be set to ${String(e.value)}.`,
    );
    showNoticeNotification(
      `You can't enable ${escapeHTML(funbox.replace(/_/g, " "))}:<br />${errorStrings.map((s) => escapeHTML(s)).join("<br />")}`,
      { durationMs: 5000, useInnerHtml: true },
    );
    return false;
  }
  if (!TribeConfigCheck.canChangeConfig(tribeOverride)) return false;

  const current = getConfig.funbox;
  const newConfig: FunboxName[] = current.includes(funbox)
    ? current.filter((it) => it !== funbox)
    : [...current, funbox].sort();

  if (!isConfigValueValid("funbox", newConfig, ConfigSchemas.FunboxSchema)) {
    return false;
  }

  setConfigStore("funbox", newConfig);
  // in a room, the room's: never saved
  saveToLocalStorage("funbox", nosave === true || getRoom() !== undefined);
  if (!tribeOverride) TribeConfigSyncEvent.dispatch();

  return true;
}
