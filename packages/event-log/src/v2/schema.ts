import { z } from "zod";
import { Mode2Schema, ModeSchema } from "@monkeytype/schemas/shared";
import { CustomTextLimitModeSchema } from "@monkeytype/schemas/util";
import { KeydownEventData } from "../events";
import { EVENT_LOG_V2_VERSION, EventLogV2 } from "./types";

// browsers send codes outside the Keycode list, so any string is accepted
const CodeSchema = z.string() as unknown as z.ZodType<KeydownEventData["code"]>;
const Flag = z.literal(true).optional();
const Delta = z.number().int();

const KeyDataSchema = z
  .object({ code: CodeSchema, ctrl: Flag, shift: Flag, alt: Flag, meta: Flag })
  .strict();

const BaseInputDataSchema = z.object({
  charIndex: z.number().int(),
  wordIndex: z.number().int(),
  inputValue: z.string(),
  automatic: Flag,
});

const EventV2Schema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("keydown"),
      deltaCentiMs: Delta,
      data: KeyDataSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("keyup"),
      deltaCentiMs: Delta,
      data: KeyDataSchema.extend({ estimated: Flag }).strict(),
    })
    .strict(),
  z
    .object({
      type: z.literal("timer"),
      deltaCentiMs: Delta,
      data: z.union([
        z
          .object({
            event: z.literal("step"),
            timer: z.number(),
            drift: z.number().optional(),
            slowTimer: Flag,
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
      ]),
    })
    .strict(),
  z
    .object({
      type: z.literal("input"),
      deltaCentiMs: Delta,
      data: z.union([
        BaseInputDataSchema.extend({
          inputType: z.enum([
            "insertText",
            "insertCompositionText",
            "insertFromComposition",
            "insertLineBreak",
          ]),
          data: z.string(),
          correct: z.boolean(),
          isCompositionEnding: Flag,
          inputStopped: Flag,
          commitsWord: Flag,
          lastWord: Flag,
        }).strict(),
        BaseInputDataSchema.extend({
          inputType: z.enum(["deleteWordBackward", "deleteContentBackward"]),
          clearedNextWord: Flag,
        }).strict(),
      ]),
    })
    .strict(),
  z
    .object({
      type: z.literal("composition"),
      deltaCentiMs: Delta,
      data: z.union([
        z
          .object({ event: z.literal("start"), wordIndex: z.number().int() })
          .strict(),
        z
          .object({
            event: z.enum(["update", "end"]),
            data: z.string(),
            wordIndex: z.number().int(),
          })
          .strict(),
      ]),
    })
    .strict(),
]);

const ContextSchema = z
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

/**
 * Shape check of a stored log. Content checks (does it match the result)
 * belong to anticheat.
 */
export const EventLogV2Schema = z
  .object({
    version: z.literal(EVENT_LOG_V2_VERSION),
    context: ContextSchema,
    events: z.array(EventV2Schema),
  })
  .strict();

// every log the client can encode must pass the schema: a new event field
// added to v1 but not here fails typechecking
type SchemaAcceptsEveryLog<T extends z.input<typeof EventLogV2Schema>> = T;
export type _SchemaAcceptsEveryLog = SchemaAcceptsEveryLog<EventLogV2>;

/** Parse an unknown value as a stored v2 log, throwing when it isn't one. */
export function parseEventLogV2(value: unknown): EventLogV2 {
  return EventLogV2Schema.parse(value);
}
