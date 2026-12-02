import { z } from "zod";
import { TestEventType } from "./events";
import { EventLog, EventLogContextSchema, EventLogSchema } from "./event-log";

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
export const EventLogV1Schema = z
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
export type EventLogV1 = z.infer<typeof EventLogV1Schema>;

export function toV1(log: EventLog): EventLogV1 {
  const v1: EventLogV1 = {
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
    v1.types += TYPE_CHARS[event.type];
    // testMs is roundTo2'd, so centi-ms is exact up to float noise
    const centiMs = Math.round(event.testMs * 100);
    v1.deltaCentiMs.push(centiMs - previous);
    previous = centiMs;

    const columns = v1[event.type];
    const index = counts[event.type]++;
    const data = event.data as Record<string, unknown>;
    for (const key of Object.keys(data)) {
      columns[key] ??= Array<null>(index).fill(null);
    }
    for (const [key, column] of Object.entries(columns)) {
      column.push(data[key] ?? null);
    }
  }
  return v1;
}

/** Throws when the columns don't line up or a rebuilt event is invalid. */
export function fromV1(v1: EventLogV1): EventLog {
  if (v1.types.length !== v1.deltaCentiMs.length) {
    throw new Error("types and deltaCentiMs differ in length");
  }
  const counts = { keydown: 0, keyup: 0, timer: 0, input: 0, composition: 0 };
  let centiMs = 0;
  const events: unknown[] = [];
  for (let i = 0; i < v1.types.length; i++) {
    const type = TYPE_BY_CHAR[v1.types.charAt(i)] as TestEventType;
    const index = counts[type]++;
    centiMs += v1.deltaCentiMs[i] as number;
    const data: Record<string, unknown> = {};
    for (const [key, column] of Object.entries(v1[type])) {
      const value = column[index];
      if (value !== null && value !== undefined) data[key] = value;
    }
    events.push({ type, testMs: centiMs / 100, data });
  }
  for (const type of TYPES) {
    for (const [key, column] of Object.entries(v1[type])) {
      if (column.length !== counts[type]) {
        throw new Error(
          `${type}.${key} has ${column.length} values, expected ${counts[type]}`,
        );
      }
    }
  }
  return EventLogSchema.parse({ context: v1.context, events });
}

/** Parse an unknown value as a serialized log, throwing when it isn't one. */
export function parseEventLogV1(value: unknown): EventLog {
  return fromV1(EventLogV1Schema.parse(value));
}
