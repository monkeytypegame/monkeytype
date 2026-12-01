import { z } from "zod";
import { Mode2Schema, ModeSchema } from "@monkeytype/schemas/shared";
import { CustomTextLimitModeSchema } from "@monkeytype/schemas/util";
import { TestEventNoMsSchema } from "../events";

export const EVENT_LOG_VERSION = 1;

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
 * event in order, each with `testMs` (ms since test start, negative before it),
 * plus the context needed to replay it (target words, mode, bailed out).
 * The runtime format: live stats, the result, replay and the event log viewer
 * all read it.
 */
export const EventLogV1Schema = z
  .object({
    version: z.literal(EVENT_LOG_VERSION),
    events: z.array(TestEventNoMsSchema),
    context: EventLogContextSchema,
  })
  .strict();
export type EventLogV1 = z.infer<typeof EventLogV1Schema>;
