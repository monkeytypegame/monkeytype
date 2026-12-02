import { z } from "zod";
import { Mode2Schema, ModeSchema } from "./shared";
import { CustomTextLimitModeSchema } from "./util";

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

export type Keycode =
  | "Backquote"
  | "Digit1"
  | "Digit2"
  | "Digit3"
  | "Digit4"
  | "Digit5"
  | "Digit6"
  | "Digit7"
  | "Digit8"
  | "Digit9"
  | "Digit0"
  | "Minus"
  | "Equal"
  | "Tab"
  | "KeyQ"
  | "KeyW"
  | "KeyE"
  | "KeyR"
  | "KeyT"
  | "KeyY"
  | "KeyU"
  | "KeyI"
  | "KeyO"
  | "KeyP"
  | "BracketLeft"
  | "BracketRight"
  | "Backslash"
  | "KeyA"
  | "KeyS"
  | "KeyD"
  | "KeyF"
  | "KeyG"
  | "KeyH"
  | "KeyJ"
  | "KeyK"
  | "KeyL"
  | "Semicolon"
  | "Quote"
  | "KeyZ"
  | "KeyX"
  | "KeyC"
  | "KeyV"
  | "KeyB"
  | "KeyN"
  | "KeyM"
  | "Comma"
  | "Period"
  | "Slash"
  | "Space"
  | "ShiftLeft"
  | "IntlBackslash"
  | "ShiftRight"
  | "ArrowUp"
  | "ArrowLeft"
  | "ArrowDown"
  | "ArrowRight"
  | "NumpadMultiply"
  | "NumpadSubtract"
  | "NumpadAdd"
  | "NumpadDecimal"
  | "NumpadEqual"
  | "NumpadDivide"
  | "Numpad0"
  | "Numpad1"
  | "Numpad2"
  | "Numpad3"
  | "Numpad4"
  | "Numpad5"
  | "Numpad6"
  | "Numpad7"
  | "Numpad8"
  | "Numpad9"
  | "NumpadEnter"
  | "Enter"
  | "Backspace";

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
type NoMsOf<T extends TestEventType> = Extract<TestEventNoMs, { type: T }>;
// the live log also keeps `ms`, the raw performance.now() timestamp
type WithMs<T extends TestEventType> = NoMsOf<T> & { ms: number };

export type KeydownEvent = WithMs<"keydown">;
export type KeyupEvent = WithMs<"keyup">;
export type TimerEvent = WithMs<"timer">;
export type InputEvent = WithMs<"input">;
export type CompositionTestEvent = WithMs<"composition">;
export type TestEvent =
  | KeydownEvent
  | KeyupEvent
  | TimerEvent
  | InputEvent
  | CompositionTestEvent;

export type InputEventNoMs = NoMsOf<"input">;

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

/**
 * One test's full record: every keydown, keyup, input, composition and timer
 * event in order, each with `testMs`, plus the context needed to replay it
 * (target words, mode, bailed out). The in-memory form: live stats, the
 * result, replay and the event log viewer all read it. Stored and pasted as
 * `SerializedEventLog`.
 */
export const EventLogSchema = z
  .object({
    context: EventLogContextSchema,
    events: z.array(TestEventNoMsSchema),
  })
  .strict();
export type EventLog = z.infer<typeof EventLogSchema>;

export const EVENT_LOG_VERSION = 1;

const TYPE_CHARS = {
  keydown: "d",
  keyup: "u",
  timer: "t",
  input: "i",
  composition: "c",
} as const satisfies Record<TestEventType, string>;
const TYPES = Object.keys(TYPE_CHARS) as TestEventType[];
const TYPE_BY_CHAR = Object.fromEntries(
  TYPES.map((type) => [TYPE_CHARS[type], type]),
) as Record<string, TestEventType>;

/** One array per data field of a type, a slot per event, `null` where absent. */
const ColumnsSchema = z.record(z.string(), z.array(z.unknown()));

/**
 * The serialized event log: columns instead of an event per row, so every
 * field name is written once. `types` has a char per event (`TYPE_CHARS`),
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

export function serializeEventLog(log: EventLog): SerializedEventLog {
  const serialized: SerializedEventLog = {
    version: EVENT_LOG_VERSION,
    context: log.context,
    types: "",
    deltaCentiMs: [],
    keydown: {},
    keyup: {},
    timer: {},
    input: {},
    composition: {},
  };
  const counts = { keydown: 0, keyup: 0, timer: 0, input: 0, composition: 0 };
  let previous = 0;
  for (const event of log.events) {
    serialized.types += TYPE_CHARS[event.type];
    // testMs is roundTo2'd, so centi-ms is exact up to float noise
    const centiMs = Math.round(event.testMs * 100);
    serialized.deltaCentiMs.push(centiMs - previous);
    previous = centiMs;

    const columns = serialized[event.type];
    const index = counts[event.type]++;
    const data = event.data as Record<string, unknown>;
    for (const key of Object.keys(data)) {
      columns[key] ??= Array<null>(index).fill(null);
    }
    for (const [key, column] of Object.entries(columns)) {
      column.push(data[key] ?? null);
    }
  }
  return serialized;
}

/** Throws when the columns don't line up or a rebuilt event is invalid. */
export function deserializeEventLog(serialized: SerializedEventLog): EventLog {
  if (serialized.types.length !== serialized.deltaCentiMs.length) {
    throw new Error("types and deltaCentiMs differ in length");
  }
  const counts = { keydown: 0, keyup: 0, timer: 0, input: 0, composition: 0 };
  let centiMs = 0;
  const events: unknown[] = [];
  for (let i = 0; i < serialized.types.length; i++) {
    const type = TYPE_BY_CHAR[serialized.types.charAt(i)] as TestEventType;
    const index = counts[type]++;
    centiMs += serialized.deltaCentiMs[i] as number;
    const data: Record<string, unknown> = {};
    for (const [key, column] of Object.entries(serialized[type])) {
      const value = column[index];
      if (value !== null && value !== undefined) data[key] = value;
    }
    events.push({ type, testMs: centiMs / 100, data });
  }
  for (const type of TYPES) {
    for (const [key, column] of Object.entries(serialized[type])) {
      if (column.length !== counts[type]) {
        throw new Error(
          `${type}.${key} has ${column.length} values, expected ${counts[type]}`,
        );
      }
    }
  }
  return EventLogSchema.parse({ context: serialized.context, events });
}

/** Parse an unknown value as a serialized log, throwing when it isn't one. */
export function parseSerializedEventLog(value: unknown): EventLog {
  return deserializeEventLog(SerializedEventLogSchema.parse(value));
}
