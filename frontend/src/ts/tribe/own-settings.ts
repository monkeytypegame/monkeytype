import { createEffect, createRoot, on } from "solid-js";
import { applyConfig } from "../config/lifecycle";
import {
  getOwnConfig,
  isOwnConfigHeld,
  releaseOwnConfig,
} from "../config/persistence";
import { getConfig } from "../config/store";
import { getRoom, isDisconnected } from "../states/tribe";
import * as CustomText from "../test/engine/custom-text";
import * as FunboxMemory from "../test/engine/funbox/funbox-memory";
import * as PractiseWords from "../test/engine/practise-words";
import { getRestartOptions, getTestPhase } from "../test/engine/state";
import { restartTest } from "../test/test-logic";
import { isTestPageMounted } from "../test/test-page-bridge";
import {
  areRoomSettingsApplied,
  clearRoomSettingsApplied,
} from "./tribe-config";

/**
 * Whether a test of the room's still needs its settings: one running, its
 * result (a settings change would restart it), or a repeat or practise of it.
 */
function isTestUsingSettings(): boolean {
  if (!isTestPageMounted()) return false;
  const phase = getTestPhase();
  return (
    phase === "active" ||
    phase === "finished" ||
    getRestartOptions().withSameWordset ||
    PractiseWords.before.mode !== null
  );
}

/**
 * Gives the user their own settings back once out of the room, when no test
 * of the room's needs them anymore. Returns whether it did.
 */
async function restoreOwnSettings(): Promise<boolean> {
  if (!isOwnConfigHeld() || getRoom() !== undefined) return false;
  const disconnected = isDisconnected();
  if (!areRoomSettingsApplied() && !disconnected) return false;
  if (isTestUsingSettings()) return false;

  const config = getOwnConfig();
  // still in Tribe: its timer style stays (see connect)
  if (!disconnected) config.timerStyle = getConfig.timerStyle;
  clearRoomSettingsApplied();
  CustomText.clearRoomSettings();
  // remembered for the room's funboxes, not the user's
  FunboxMemory.clear();
  await applyConfig(config, { tribeOverride: true });
  if (disconnected) releaseOwnConfig();
  return true;
}

// Out of the room or disconnected: the user's own settings come back, at once
// or when the room's test is over (restarted, or its page left)
createRoot(() => {
  createEffect(
    on(
      () => ({
        inRoom: getRoom() !== undefined,
        disconnected: isDisconnected(),
        testPage: isTestPageMounted(),
        phase: getTestPhase(),
      }),
      (now, previous) => {
        // a restart passes through idle before its options are known: waits
        // for the restart itself
        if (
          now.testPage &&
          now.phase === "idle" &&
          previous?.phase === "active"
        ) {
          return;
        }
        void restoreOwnSettings().then((restored) => {
          // custom text alone doesn't restart the test
          if (restored) void restartTest({ settingsChanged: true });
        });
      },
      { defer: true },
    ),
  );
});
