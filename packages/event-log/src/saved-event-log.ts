import type { Configuration } from "@monkeytype/schemas/configuration";
import type { CompletedEvent } from "@monkeytype/schemas/results";

/**
 * Whether a result's event log may become the user's saved event log: a
 * pb-eligible time 60 result at or above the configured speed. The client
 * sends the log for exactly these results and the server requires it.
 * `funboxCanGetPb`: every active funbox can get a pb (callers check it with
 * `getFunbox`).
 */
export function qualifiesForSavedEventLog(
  result: Pick<
    CompletedEvent,
    "mode" | "mode2" | "wpm" | "acc" | "stopOnLetter" | "bailedOut"
  >,
  funboxCanGetPb: boolean,
  config: Pick<Configuration["results"]["savedEventLog"], "enabled" | "minWpm">,
): boolean {
  if (!config.enabled) return false;
  if (result.mode !== "time" || result.mode2 !== "60") return false;
  if (result.wpm < config.minWpm) return false;
  // same exclusions as the personal best check
  if (result.bailedOut) return false;
  if (result.stopOnLetter && result.acc < 100) return false;
  return funboxCanGetPb;
}
