import { z } from "zod";
import {
  EventLog,
  EventLogContextSchema,
  EventLogSchema,
  TestEventType,
} from "./types";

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
