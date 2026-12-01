import { z } from "zod";
import { Configuration } from "./configuration";
import { CompletedEvent } from "./results";
import type { Keycode } from "./keys";
import { Mode2Schema, ModeSchema } from "./shared";
import { CustomTextLimitModeSchema } from "./util";

// Event log schemas and the types inferred from them. The functions live in
// @monkeytype/event-log. The live log's `ms` timestamps are frontend only.

export const InsertInputTypeSchema = z.enum([
  "insertText",
  "insertCompositionText",
  "insertFromComposition", // safari firing a deprecated input type - thanks apple!
  "insertLineBreak",
]);
export type InsertInputType = z.infer<typeof InsertInputTypeSchema>;

export const DeleteInputTypeSchema = z.enum([
  "deleteWordBackward",
  "deleteContentBackward",
]);
export type DeleteInputType = z.infer<typeof DeleteInputTypeSchema>;

const Flag = z.literal(true).optional();

// any string passes at runtime: a stored log is checked for shape, and a code
// outside the Keycode list doesn't make it unreadable
const KeyCodeSchema = z.custom<Keycode | "NoCode" | `NoCode${number}`>(
  (value) => typeof value === "string",
);

export const KeydownEventDataSchema = z
  .object({
    code: KeyCodeSchema,
    ctrl: Flag,
    shift: Flag,
    alt: Flag,
    meta: Flag,
  })
  .strict();

export const KeyupEventDataSchema = KeydownEventDataSchema.extend({
  // true if this event never happened, but was estimated (force keyup on test end)
  estimated: Flag,
}).strict();

export const TimerEventDataSchema = z.union([
  z
    .object({
      event: z.literal("step"),
      timer: z.number(),
      // omitted on catchup steps (they all fire at the same testMs in a
      // synchronous burst, so per-tick drift isn't a real measurement)
      drift: z.number().optional(),
      slowTimer: Flag,
      // true when this step fired as part of a catch-up burst from a stall
      // (timerStep ran with the cheap path; only the final step of the burst
      // has the full WPM/UI side effects)
      catchup: Flag,
    })
    .strict(),
  z
    .object({
      event: z.enum(["start", "end"]),
      timer: z.number(),
      date: z.number(),
    })
    .strict(),
]);

const BaseInputEventDataSchema = z.object({
  charIndex: z.number().int(),
  wordIndex: z.number().int(),
  inputValue: z.string(),
  // true when monkeytype produced this input itself instead of the user
  // pressing a key - delete on error, code mode auto indentation. There is no
  // keydown behind these, and they share the timestamp of the keypress that
  // triggered them.
  automatic: Flag,
});

export const InputEventDataSchema = z.union([
  BaseInputEventDataSchema.extend({
    inputType: InsertInputTypeSchema,
    data: z.string(),
    correct: z.boolean(),
    isCompositionEnding: Flag,
    inputStopped: Flag,
    // true when this was a space that advanced to the next word (commit
    // attempt) rather than being inserted as a literal character
    commitsWord: Flag,
    lastWord: Flag,
  }).strict(),
  BaseInputEventDataSchema.extend({
    inputType: DeleteInputTypeSchema,
    // true on the destination event of a regression that crossed back
    // over a word with leftover content (e.g. Firefox Ctrl+Backspace
    // eating sentinel + non-word residue). The cleared word is
    // wordIndex + 1.
    clearedNextWord: Flag,
  }).strict(),
]);

export const CompositionTestEventDataSchema = z.union([
  z.object({ event: z.literal("start"), wordIndex: z.number().int() }).strict(),
  z
    .object({
      event: z.enum(["update", "end"]),
      data: z.string(),
      wordIndex: z.number().int(),
    })
    .strict(),
]);

function event<Type extends string, Data extends z.ZodTypeAny>(
  type: Type,
  data: Data,
): z.ZodObject<
  { type: z.ZodLiteral<Type>; testMs: z.ZodNumber; data: Data },
  "strict"
> {
  return z.object({ type: z.literal(type), testMs: z.number(), data }).strict();
}

/** One event: `testMs` is ms since test start, negative before it. */
export const TestEventNoMsSchema = z.discriminatedUnion("type", [
  event("keydown", KeydownEventDataSchema),
  event("keyup", KeyupEventDataSchema),
  event("timer", TimerEventDataSchema),
  event("input", InputEventDataSchema),
  event("composition", CompositionTestEventDataSchema),
]);
export type TestEventNoMs = z.infer<typeof TestEventNoMsSchema>;

export type TestEventType = TestEventNoMs["type"];
export type InputEventNoMs = Extract<TestEventNoMs, { type: "input" }>;

export type KeydownEventData = z.infer<typeof KeydownEventDataSchema>;
export type KeyupEventData = z.infer<typeof KeyupEventDataSchema>;
export type TimerEventData = z.infer<typeof TimerEventDataSchema>;
export type InputEventData = z.infer<typeof InputEventDataSchema>;
export type CompositionTestEventData = z.infer<
  typeof CompositionTestEventDataSchema
>;
export type TestEventData = TestEventNoMs["data"];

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

/**
 * One test's full record: every keydown, keyup, input, composition and timer
 * event in order, each with `testMs`, plus the context needed to replay it
 * (target words, mode, bailed out). The in-memory form: live stats, the
 * result, replay and the event log viewer all read it. Stored, uploaded and pasted as
 * `CompressedEventLog`.
 */
export const EventLogSchema = z
  .object({
    version: z.literal(EVENT_LOG_VERSION),
    context: EventLogContextSchema,
    events: z.array(TestEventNoMsSchema),
  })
  .strict();
export type EventLog = z.infer<typeof EventLogSchema>;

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
