import { createRoot, createSignal } from "solid-js";
import { createEffectOn } from "../../hooks/effects";
import { z } from "zod";
import { setConfig } from "../../config/setters";
import { getConfig } from "../../config/store";
import { setCustomTextIndicator } from "../../states/core";
import { showNoticeNotification } from "../../states/notifications";
import { LocalStorageWithSchema } from "../../utils/local-storage-with-schema";
import * as CustomText from "./custom-text";
import * as MissedWordsHistory from "./missed-words-history";
import { Mode } from "@monkeytype/schemas/shared";
import { CustomTextSettings } from "@monkeytype/schemas/results";

// "missed" mode: a custom test of random words from your all-time missed words

export const LENGTHS = [10, 25, 50, 100] as const;
// how many of the most-missed words the test draws from
const POOL_SIZE = 50;

const lengthLS = new LocalStorageWithSchema({
  key: "missedModeLength",
  schema: z.number().int().min(1).max(1000),
  fallback: 25,
});

export type Kind = "missed" | "letters";
const [kind, setKind] = createSignal<Kind | null>(null);
const isActive = (): boolean => kind() !== null;
// weak-letters practice draws from a fixed word list picked at start
let lettersPool: string[] = [];
const [length, setLengthSignal] = createSignal(lengthLS.get());
export { isActive, kind, length };

// shortcut: kept in memory only, so closing the tab while in missed mode leaves
// the missed words as the custom text; persist it if that bothers users
let before: { mode: Mode; customText: CustomTextSettings } | null = null;

export function pool(history: Record<string, number>): string[] {
  return Object.entries(history)
    .sort((a, b) => b[1] - a[1])
    .slice(0, POOL_SIZE)
    .map(([word]) => word);
}

function apply(): boolean {
  const words =
    kind() === "letters" ? lettersPool : pool(MissedWordsHistory.get());
  if (words.length === 0) return false;
  CustomText.setPipeDelimiter(false);
  CustomText.setText(words);
  CustomText.setMode("random");
  CustomText.setLimitMode("word");
  CustomText.setLimitValue(length());
  return true;
}

/**
 * Starts missed mode, or weak-letters practice when given its words. False
 * (with a notice) when there is nothing to practise yet.
 */
export function start(letterWords?: string[]): boolean {
  const wasActive = isActive();
  const prevKind = kind();
  if (!wasActive) {
    before = { mode: getConfig.mode, customText: CustomText.getData() };
  }
  const next: Kind = letterWords === undefined ? "missed" : "letters";
  if (letterWords !== undefined) lettersPool = letterWords;
  setKind(next);
  if (!apply()) {
    setKind(prevKind);
    if (!wasActive) before = null;
    showNoticeNotification(
      next === "missed"
        ? "No missed words yet. Finish a few tests first."
        : "Not enough typing data for weak letters yet.",
    );
    return false;
  }
  setConfig("mode", "custom", { nosave: true });
  setCustomTextIndicator({
    name: next === "missed" ? "missed words" : "weak letters",
    isLong: false,
  });
  return true;
}

/** Picks up words missed in the last test; call before each restart. */
export function refresh(): void {
  if (isActive()) apply();
}

export function setLength(value: number): void {
  lengthLS.set(value);
  setLengthSignal(value);
  refresh();
}

/** Leaves missed mode and puts the user's own custom text back. */
export function stop(): void {
  if (!isActive()) return;
  setKind(null);
  setCustomTextIndicator(undefined);
  if (before !== null) {
    const { text, mode, limit, pipeDelimiter } = before.customText;
    CustomText.setText(text);
    CustomText.setMode(mode);
    CustomText.setLimitMode(limit.mode);
    CustomText.setLimitValue(limit.value);
    CustomText.setPipeDelimiter(pipeDelimiter);
  }
  before = null;
}

// switching to any other mode (buttons, command line, presets) leaves missed mode
createRoot(() => {
  createEffectOn(
    () => getConfig.mode,
    (mode) => {
      if (mode !== "custom") stop();
    },
    { defer: true },
  );
});
