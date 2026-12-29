import * as TribeConfigSyncEvent from "../observables/tribe-config-sync-event";
import {
  getRoom,
  getSelf,
  isInARoom,
  setIsConfigSyncing,
} from "../states/tribe";
import tribeSocket from "./tribe-socket";
import * as TribeTypes from "./types";
import { debounce } from "throttle-debounce";
import * as CustomText from "../test/engine/custom-text";
import { CustomTextSettings } from "@monkeytype/schemas/results";
import { getConfig } from "../config/store";
import { Config } from "@monkeytype/schemas/configs";
import { unwrap } from "solid-js/store";
import { applyConfig } from "../config/lifecycle";
import { configMetadata } from "../config/metadata";
import { typedKeys } from "@monkeytype/util/objects";
import { showNoticeNotification } from "../states/notifications";
import { getExceededLimit, limitValue } from "./config-limits";
import {
  MAX_CUSTOM_TEXT_CHARACTERS,
  MAX_CUSTOM_TEXT_ENTRIES,
  limitCustomText,
} from "./custom-text-limit";

export function isConfigInfinite(config: TribeTypes.RoomConfig): boolean {
  const timeModeInfinite = config.mode === "time" && config.time === 0;
  const wordsModeInfinite = config.mode === "words" && config.words === 0;
  const customModeInfinite =
    config.mode === "custom" &&
    ((config.customText.limit.mode === "time" &&
      config.customText.limit.value === 0) ||
      (config.customText.limit.mode === "word" &&
        config.customText.limit.value === 0) ||
      (config.customText.limit.mode === "section" &&
        config.customText.limit.value === 0));

  return timeModeInfinite || wordsModeInfinite || customModeInfinite;
}

// a room's settings are in use, also after leaving it until they're restored
let roomSettingsApplied = false;

export function areRoomSettingsApplied(): boolean {
  return roomSettingsApplied;
}

/** The user's own settings are back in use. */
export function clearRoomSettingsApplied(): void {
  roomSettingsApplied = false;
}

export async function apply(roomConfig: TribeTypes.RoomConfig): Promise<void> {
  roomSettingsApplied = true;
  // the room's config may come from the store (a proxy, not cloneable)
  const config = structuredClone(unwrap(roomConfig));
  // all of it: its mode, limit and delimiter too
  CustomText.setData(config.customText, true);

  // the room's settings over the current config
  const configToApply = structuredClone(unwrap(getConfig)) as Partial<Config>;
  const { customText: _customText, ...roomKeys } = config;
  for (const key of typedKeys(roomKeys)) {
    if (roomKeys[key] !== undefined) {
      // @ts-expect-error the value is of the key's type
      configToApply[key] = roomKeys[key];
    }
  }

  await applyConfig(configToApply, {
    tribeOverride: true,
  });
}

function sync(): void {
  if (!isInARoom()) return;
  if (!getSelf()?.isLeader) return;
  setIsConfigSyncing(true);
  debouncedSync();
}

const debouncedSync = debounce(1000, () => {
  tribeSocket.out.room.updateConfig(getTribeConfig());
});

/**
 * The custom text, cut to what the tribe server accepts. A longer one is cut
 * here too, so this player types the same text as the room.
 */
function getLimitedCustomText(): CustomTextSettings {
  const { settings, trimmed } = limitCustomText(CustomText.getData());
  if (trimmed) {
    // creating a room: the room's config brings it, the user's own stays
    if (getRoom() !== undefined) CustomText.setData(settings, true);
    showNoticeNotification(
      `Custom text cut to fit Tribe's limit of ${MAX_CUSTOM_TEXT_ENTRIES} words and ${MAX_CUSTOM_TEXT_CHARACTERS.toLocaleString()} characters`,
      { important: true },
    );
  }
  return settings;
}

export function getTribeConfig(): TribeTypes.RoomConfig {
  const test: Partial<TribeTypes.RoomConfig> = {};
  Object.entries(configMetadata).map(([key, meta]) => {
    const typedKey = key as keyof TribeTypes.RoomConfig;
    if ("tribeBlocked" in meta && meta.tribeBlocked) {
      // @ts-expect-error customText skipped above
      // oxlint-disable-next-line typescript/no-unsafe-assignment
      test[typedKey] = structuredClone(unwrap(getConfig)[typedKey]);
    }
  });

  test.customText = getLimitedCustomText();

  // creating a room from zen mode, which tribe doesn't have
  if (getConfig.mode === "zen") {
    test.mode = "time";
    showNoticeNotification(
      "Zen mode isn't available in Tribe rooms, using time mode",
      { important: true },
    );
  }

  // creating a room with more than it allows: in a room it can't be set
  for (const key of ["words", "time"] as const) {
    const value = getConfig[key];
    const exceededLimit = getExceededLimit(key, value);
    if (exceededLimit === undefined) continue;
    test[key] = limitValue(key, value);
    if (getConfig.mode === key) {
      showNoticeNotification(
        `Test cut to fit Tribe's limit of ${exceededLimit}`,
        { important: true },
      );
    }
  }
  return test as TribeTypes.RoomConfig;
}

TribeConfigSyncEvent.subscribe(() => {
  sync();
});
