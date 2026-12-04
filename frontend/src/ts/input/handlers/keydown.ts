import { getConfig } from "../../config/store";
import * as TestLogic from "../../test/test-logic";
import { getCharFromEvent } from "../../test/layout-emulator";
import { emulateInsertText } from "./insert-text";
import {
  showNoticeNotification,
  showErrorNotification,
} from "../../states/notifications";
import * as KeyConverter from "../../utils/key-converter";
import * as ShiftTracker from "../../test/shift-tracker";
import { isLongTest } from "../../test/engine/test-settings";
import {
  getLastBailoutAttempt,
  setCorrectShiftUsed,
  setLastBailoutAttempt,
} from "../state";
import { Keycode } from "../../constants/keys";
import { isRestartAnimating, loadKeymapLayout } from "../../states/test";
import {
  isTestFinished,
  isTestRestarting,
  wordsHaveTab,
} from "../../test/engine/state";
import {
  ensureCaptureWindowListeners,
  keystrokeCapture,
} from "../../analysis/capture";

import { logTestEvent } from "../../test/engine/events/data";
import { getTestEventCode, keysToTrack } from "../helpers/test-event-code";

export async function handleTab(e: KeyboardEvent, now: number): Promise<void> {
  if (wordsHaveTab() && !e.shiftKey) {
    await emulateInsertText({ data: "\t", now });
    e.preventDefault();
    return;
  }
}

export async function handleEnter(
  e: KeyboardEvent,
  _now: number,
): Promise<void> {
  if (e.shiftKey) {
    if (getConfig.mode === "zen") {
      TestLogic.finish();
      return;
    } else if (isLongTest()) {
      const delay = Date.now() - getLastBailoutAttempt();
      if (getLastBailoutAttempt() === -1 || delay > 200) {
        setLastBailoutAttempt(Date.now());
        if (delay >= 5000) {
          showNoticeNotification(
            "Please double tap shift+enter to confirm bail out",
            {
              important: true,
              durationMs: 5000,
            },
          );
        }
        e.preventDefault();
        return;
      } else {
        TestLogic.finish({ type: "bailedOut" });
        return;
      }
    }
  }
}

export async function handleOppositeShift(event: KeyboardEvent): Promise<void> {
  if (
    getConfig.oppositeShiftMode === "keymap" &&
    getConfig.keymapLayout !== "overrideSync"
  ) {
    let keymapLayout = await loadKeymapLayout().catch(() => undefined);
    if (keymapLayout === undefined) {
      showErrorNotification("Failed to load keymap layout");

      return;
    }

    const keycode = KeyConverter.layoutKeyToKeycode(event.key, keymapLayout);
    setCorrectShiftUsed(
      keycode === undefined ? true : ShiftTracker.isUsingOppositeShift(keycode),
    );
  } else {
    setCorrectShiftUsed(
      ShiftTracker.isUsingOppositeShift(event.code as Keycode),
    );
  }
}

export async function onKeydown(event: KeyboardEvent): Promise<void> {
  ensureCaptureWindowListeners();
  keystrokeCapture.handleKeyDown(event, {
    canRecord:
      !isTestFinished() && !isTestRestarting() && !isRestartAnimating(),
    wordsHaveTab: wordsHaveTab(),
  });

  if (event.repeat) {
    // just ignore all repeats
    return;
  }

  const now = performance.now();

  const code = getTestEventCode(event);
  if (keysToTrack.has(code)) {
    logTestEvent("keydown", now, {
      code,
      ctrl: event.ctrlKey ? true : undefined,
      shift: event.shiftKey ? true : undefined,
      alt: event.altKey ? true : undefined,
      meta: event.metaKey ? true : undefined,
    });
  }

  if (
    event.key === "Home" ||
    event.key === "End" ||
    event.key === "PageUp" ||
    event.key === "PageDown" ||
    event.key.startsWith("Arrow")
  ) {
    event.preventDefault();
    return;
  }

  if (getConfig.oppositeShiftMode !== "off") {
    await handleOppositeShift(event);
  }

  if (getConfig.layout !== "default") {
    const emulatedChar = await getCharFromEvent(event);
    if (emulatedChar !== null) {
      keystrokeCapture.patchEmulatedKey(event, emulatedChar);
      await emulateInsertText({ data: emulatedChar, now });
      event.preventDefault();
      return;
    }
  }

  if (event.key === "Tab") {
    await handleTab(event, now);
    return;
  }

  if (event.key === "Enter") {
    await handleEnter(event, now);
    return;
  }
}
