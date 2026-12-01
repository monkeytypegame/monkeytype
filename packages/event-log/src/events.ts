import { z } from "zod";
import { DeleteInputTypeSchema, InsertInputTypeSchema } from "./input-type";
import { Keycode } from "./keycode";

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

type EventSchema<
  Type extends string,
  Data extends z.ZodTypeAny,
  Time extends z.ZodRawShape,
> = z.ZodObject<{ type: z.ZodLiteral<Type> } & Time & { data: Data }, "strict">;

type TestEventSchema<Time extends z.ZodRawShape> = z.ZodDiscriminatedUnion<
  "type",
  [
    EventSchema<"keydown", typeof KeydownEventDataSchema, Time>,
    EventSchema<"keyup", typeof KeyupEventDataSchema, Time>,
    EventSchema<"timer", typeof TimerEventDataSchema, Time>,
    EventSchema<"input", typeof InputEventDataSchema, Time>,
    EventSchema<"composition", typeof CompositionTestEventDataSchema, Time>,
  ]
>;

/**
 * The union of every event type, each with the given time field: `testMs` in
 * v1, `deltaCentiMs` in v2. One definition, so versions can't drift apart.
 */
export function testEventSchema<Time extends z.ZodRawShape>(
  time: Time,
): TestEventSchema<Time> {
  function event<Type extends string, Data extends z.ZodTypeAny>(
    type: Type,
    data: Data,
  ): EventSchema<Type, Data, Time> {
    return z.object({ type: z.literal(type), ...time, data }).strict();
  }
  return z.discriminatedUnion("type", [
    event("keydown", KeydownEventDataSchema),
    event("keyup", KeyupEventDataSchema),
    event("timer", TimerEventDataSchema),
    event("input", InputEventDataSchema),
    event("composition", CompositionTestEventDataSchema),
  ]);
}

/** An event as stored in a v1 log: `testMs` is ms since test start. */
export const TestEventNoMsSchema = testEventSchema({ testMs: z.number() });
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
