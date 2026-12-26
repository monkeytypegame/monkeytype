import { createRoot, createSignal } from "solid-js";
import { getConfig } from "../config/store";
import { createEffectOn } from "../hooks/effects";
import {
  cancelPendingAnimationFrame,
  requestDebouncedAnimationFrame,
} from "../utils/debounced-animation-frame";
import { listenForKeyState } from "../utils/key-state";

const FRAME_ID = "pressed-keys";

const MODIFIER_CODES = new Set([
  "ShiftLeft",
  "ShiftRight",
  "ControlLeft",
  "ControlRight",
  "AltLeft",
  "AltRight",
  "MetaLeft",
  "MetaRight",
]);

// written by the key handlers, published to the signal on the next frame so
// input never renders synchronously
const held = new Set<string>();

const [getPressedKeyCodes, setPressedKeyCodes] = createSignal<
  ReadonlySet<string>
>(new Set());

/** Physical keys (KeyboardEvent.code) held down, for keymap mode "live". */
export { getPressedKeyCodes };

function resetPressedKeys(): void {
  held.clear();
  cancelPendingAnimationFrame(FRAME_ID);
  setPressedKeyCodes(new Set<string>());
}

createRoot(() =>
  createEffectOn(() => getConfig.keymapMode, resetPressedKeys, {
    defer: true,
  }),
);

/** Tracks held keys while keymap mode is "live". Called by TestPage on mount. */
export function listenForPressedKeys(signal: AbortSignal): void {
  listenForKeyState(
    signal,
    (e, isKeyDown) => {
      if (getConfig.keymapMode !== "live") return;
      if (isKeyDown) {
        if (held.has(e.code)) return;
        held.add(e.code);
      } else if (e.code === "MetaLeft" || e.code === "MetaRight") {
        // macOS sends no keyup for keys released while Cmd is held: drop
        // everything but the other modifiers
        for (const code of held) {
          if (!MODIFIER_CODES.has(code) || code === e.code) held.delete(code);
        }
      } else if (!held.delete(e.code)) {
        return;
      }
      requestDebouncedAnimationFrame(FRAME_ID, () =>
        setPressedKeyCodes(new Set(held)),
      );
    },
    resetPressedKeys,
  );
  // keyups while the window is unfocused never arrive
  window.addEventListener("blur", resetPressedKeys, { signal });
}
