import {
  getCustomTextIndicator,
  setCustomTextIndicator,
} from "../../states/core";
import { getCustomTextNames } from "./custom-text";

/**
 * Book mode is restored from local storage together with the remaining text on
 * reload. Drop it when the saved text was deleted since, otherwise the progress
 * would be written to a text that no longer exists.
 */
export function restoreCustomTextIndicator(): void {
  const indicator = getCustomTextIndicator();
  if (indicator?.isLong !== true) return;

  if (!getCustomTextNames(true).includes(indicator.name)) {
    setCustomTextIndicator(undefined);
  }
}
