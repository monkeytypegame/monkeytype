import { z } from "zod";
import { Configuration } from "./configuration";
import { CompletedEvent } from "./results";

// Only what the backend reads. The in-memory event log, its event types and
// the column layout inside a compressed log live in the frontend
// (test/engine/events).

/**
 * 12 base64 chars, so exactly 9 bytes (`31 31 15 10 d4 cb 38 6f ff`): the
 * whole compressed log is valid base64, and decoding it gives these bytes
 * followed by the gzip bytes, unchanged.
 */
export const COMPRESSED_EVENT_LOG_PREFIX = "MTEVENTLOG//";

/**
 * How an event log is uploaded, returned and pasted: base64 of the marker
 * bytes then the gzipped column JSON, so it starts with `MTEVENTLOG//`. The
 * backend never decompresses it (the anticheat does, privately); it stores
 * the decoded bytes, marker included.
 */
export const CompressedEventLogSchema = z
  .string()
  .regex(/^MTEVENTLOG\/\/[A-Za-z0-9+/]*={0,2}$/)
  .refine(isCompressedEventLog);
export type CompressedEventLog =
  `${typeof COMPRESSED_EVENT_LOG_PREFIX}${string}`;

/** Checks the prefix only: whether it decodes is up to the frontend's `decompressEventLog`. */
export function isCompressedEventLog(
  value: string,
): value is CompressedEventLog {
  return value.startsWith(COMPRESSED_EVENT_LOG_PREFIX);
}

export const SAVED_EVENT_LOG_SLOT = "fastest60";
export type SavedEventLogSlot = typeof SAVED_EVENT_LOG_SLOT;

/**
 * Whether a result's event log may become the user's saved event log: a
 * pb-eligible time 60 result at or above the configured speed. The client
 * sends the log for exactly these results and the server requires it.
 * `funboxCanGetPb`: every active funbox can get a pb (callers check it with
 * `getFunbox`, which this package can't import).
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
