import { z } from "zod";
import { testEventSchema } from "../events";
import { EventLogContextSchema } from "../v1";

export const EVENT_LOG_V2_VERSION = 2;

/**
 * Same as a v1 event, but `testMs` is replaced by `deltaCentiMs`: the integer
 * time since the previous event in hundredths of a ms (the first one's since
 * test start, so it can be negative). Repeating deltas compress far better
 * than absolute timestamps.
 */
export const TestEventV2Schema = testEventSchema({
  deltaCentiMs: z.number().int(),
});
export type TestEventV2 = z.infer<typeof TestEventV2Schema>;

/**
 * Shape check of a stored log. Content checks (does it match the result)
 * belong to anticheat.
 */
export const EventLogV2Schema = z
  .object({
    version: z.literal(EVENT_LOG_V2_VERSION),
    context: EventLogContextSchema,
    events: z.array(TestEventV2Schema),
  })
  .strict();
export type EventLogV2 = z.infer<typeof EventLogV2Schema>;

/** Parse an unknown value as a stored v2 log, throwing when it isn't one. */
export function parseEventLogV2(value: unknown): EventLogV2 {
  return EventLogV2Schema.parse(value);
}
