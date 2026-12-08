import type { Configuration } from "@monkeytype/schemas/configuration";
import type { SavedEventLogSlot } from "@monkeytype/schemas/event-log";
import type { CompletedEvent } from "@monkeytype/schemas/results";

/**
 * The slot a result's event log may be saved to, undefined when it doesn't
 * qualify: the first configured key it matches, `${mode}${mode2}` for any
 * language (eg. `time60`) or `${language}${mode}${mode2}` for one (eg.
 * `englishtime60`), for a pb-eligible result at or above the configured
 * speed. The client sends the log for exactly these results and the server
 * requires it.
 * `funboxCanGetPb`: every active funbox can get a pb (callers check it with
 * `getFunbox`).
 */
export function getSavedEventLogSlot(
  result: Pick<
    CompletedEvent,
    "mode" | "mode2" | "language" | "wpm" | "acc" | "stopOnLetter" | "bailedOut"
  >,
  funboxCanGetPb: boolean,
  config: Pick<
    Configuration["results"]["savedEventLog"],
    "enabled" | "minWpm" | "keys"
  >,
): SavedEventLogSlot | undefined {
  if (!config.enabled) return undefined;
  if (result.wpm < config.minWpm) return undefined;
  // same exclusions as the personal best check
  if (result.bailedOut) return undefined;
  if (result.stopOnLetter && result.acc < 100) return undefined;
  if (!funboxCanGetPb) return undefined;
  const anyLanguage = `${result.mode}${result.mode2}`;
  const oneLanguage = `${result.language}${anyLanguage}`;
  return config.keys.find((k) => k === anyLanguage || k === oneLanguage);
}

/** wpm above which a time result gets the bot check */
export const BOT_CHECK_MIN_WPM = 130;
/**
 * a time result shorter than this (seconds) gets the bot check: 120 plus
 * slack, as a time 120 test's measured duration runs slightly over
 */
export const BOT_CHECK_DURATION_LIMIT = 121;

/**
 * Whether a result's time and speed call for the bot check: time tests
 * shorter than `BOT_CHECK_DURATION_LIMIT` (time 15, 30, 60, 120, custom up
 * to 2 min) above `BOT_CHECK_MIN_WPM`. The client sends the event log for
 * exactly these results.
 */
export function needsBotCheck(
  result: Pick<CompletedEvent, "mode" | "testDuration" | "wpm">,
): boolean {
  return (
    result.mode === "time" &&
    result.testDuration < BOT_CHECK_DURATION_LIMIT &&
    result.wpm > BOT_CHECK_MIN_WPM
  );
}
