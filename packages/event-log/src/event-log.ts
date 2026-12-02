import { z } from "zod";
import { Mode2Schema, ModeSchema } from "@monkeytype/schemas/shared";
import { CustomTextLimitModeSchema } from "@monkeytype/schemas/util";
import { TestEventNoMsSchema } from "./events";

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
 * result, replay and the event log viewer all read it. Serialized as v1.
 */
export const EventLogSchema = z
  .object({
    context: EventLogContextSchema,
    events: z.array(TestEventNoMsSchema),
  })
  .strict();
export type EventLog = z.infer<typeof EventLogSchema>;
