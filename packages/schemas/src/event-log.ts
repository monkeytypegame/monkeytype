import { z } from "zod";
import { Configuration } from "./configuration";
import { CompletedEvent } from "./results";
import { Mode2Schema, ModeSchema } from "./shared";
import { CustomTextLimitModeSchema } from "./util";

// Only what the backend reads. The in-memory event log, its event types and
// (de)serialization live in the frontend (test/engine/events).

export const EventLogContextSchema = z
  .object({
    targetWords: z.array(z.string()),
    mode: ModeSchema,
    mode2: Mode2Schema,
    customTextLimitMode: CustomTextLimitModeSchema.optional(),
    customTextLimitValue: z.number().optional(),
    isFunboxWithNospacePropertyActive: z.boolean().optional(),
    bailedOut: z.boolean(),
    hasKorean: z.boolean(),
  })
  .strict();
export type EventLogContext = z.infer<typeof EventLogContextSchema>;

export const EVENT_LOG_VERSION = 1;

/** One array per data field of a type, a slot per event, `null` where absent. */
const ColumnsSchema = z.record(z.string(), z.array(z.unknown()));

/**
 * The serialized event log: columns instead of an event per row, so every
 * field name is written once. `types` has a char per event (`d` keydown, `u` keyup,
 * `t` timer, `i` input, `c` composition),
 * `deltaCentiMs` the integer time since the previous event in hundredths of a
 * ms (the first one's since test start, so it can be negative), and each
 * type's data fields are columns over that type's events, in order.
 */
export const SerializedEventLogSchema = z
  .object({
    version: z.literal(EVENT_LOG_VERSION),
    context: EventLogContextSchema,
    types: z.string().regex(/^[dutic]*$/),
    deltaCentiMs: z.array(z.number().int()),
    keydown: ColumnsSchema,
    keyup: ColumnsSchema,
    timer: ColumnsSchema,
    input: ColumnsSchema,
    composition: ColumnsSchema,
  })
  .strict();
export type SerializedEventLog = z.infer<typeof SerializedEventLogSchema>;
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
