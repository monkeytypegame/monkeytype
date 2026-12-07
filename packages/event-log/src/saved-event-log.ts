import type { Configuration } from "@monkeytype/schemas/configuration";
import type { CompletedEvent } from "@monkeytype/schemas/results";

/**
 * Whether a result's event log may become the user's saved event log: a
 * pb-eligible result at or above the configured speed, matching one of the
 * configured keys: `${mode}${mode2}` for any language (eg. `time60`) or
 * `${language}${mode}${mode2}` for one (eg. `englishtime60`). The client sends
 * the log for exactly these results and the server requires it.
 * `funboxCanGetPb`: every active funbox can get a pb (callers check it with
 * `getFunbox`).
 */
export function qualifiesForSavedEventLog(
  result: Pick<
    CompletedEvent,
    "mode" | "mode2" | "language" | "wpm" | "acc" | "stopOnLetter" | "bailedOut"
  >,
  funboxCanGetPb: boolean,
  config: Pick<
    Configuration["results"]["savedEventLog"],
    "enabled" | "minWpm" | "keys"
  >,
): boolean {
  if (!config.enabled) return false;
  const anyLanguage = `${result.mode}${result.mode2}`;
  const oneLanguage = `${result.language}${anyLanguage}`;
  if (!config.keys.some((k) => k === anyLanguage || k === oneLanguage)) {
    return false;
  }
  if (result.wpm < config.minWpm) return false;
  // same exclusions as the personal best check
  if (result.bailedOut) return false;
  if (result.stopOnLetter && result.acc < 100) return false;
  return funboxCanGetPb;
}
