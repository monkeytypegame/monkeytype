import { z } from "zod";
import {
  EVENT_LOG_VERSION,
  EventLog,
  EventLogContextSchema,
  EventLogSchema,
  TestEventType,
} from "@monkeytype/schemas/event-log";

/**
 * 12 base64 chars, so exactly 9 bytes (`31 31 15 10 d4 cb 38 6f ff`): the
 * whole compressed log is valid base64, and decoding it gives these bytes
 * followed by the gzip bytes, unchanged.
 */
export const COMPRESSED_EVENT_LOG_PREFIX = "MTEVENTLOG//";

/**
 * How an event log is stored, uploaded and pasted: base64 of the marker bytes
 * then the gzipped column JSON (`ColumnEventLog`), so it starts with
 * `MTEVENTLOG//`.
 */
export type CompressedEventLog =
  `${typeof COMPRESSED_EVENT_LOG_PREFIX}${string}`;

/** Checks the prefix only: whether it decodes is up to `decompressEventLog`. */
export function isCompressedEventLog(
  value: string,
): value is CompressedEventLog {
  return value.startsWith(COMPRESSED_EVENT_LOG_PREFIX);
}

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
 * Columns instead of an event per row, so every field name is written once.
 * `types` has a char per event (`TYPE_CHARS`), `deltaCentiMs` the integer time
 * since the previous event in hundredths of a ms (the first one's since test
 * start, so it can be negative), and each type's data fields are columns over
 * that type's events, in order.
 */
const ColumnEventLogSchema = z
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
type ColumnEventLog = z.infer<typeof ColumnEventLogSchema>;

export async function compressEventLog(
  log: EventLog,
): Promise<CompressedEventLog> {
  const json = JSON.stringify(toColumns(log));
  const gzipped = new Blob([json])
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(gzipped).arrayBuffer());
  return `${COMPRESSED_EVENT_LOG_PREFIX}${bytesToBase64(bytes)}`;
}

/** Throws when it isn't a compressed event log or doesn't decode to a valid one. */
export async function decompressEventLog(
  compressed: CompressedEventLog,
): Promise<EventLog> {
  // the type can be cast past: the prefix is checked at runtime too
  if (!isCompressedEventLog(compressed)) {
    throw new Error(
      `Not a compressed event log: no ${COMPRESSED_EVENT_LOG_PREFIX} prefix`,
    );
  }
  const bytes = base64ToBytes(
    compressed.slice(COMPRESSED_EVENT_LOG_PREFIX.length),
  );
  const json = await new Response(
    new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
  ).text();
  return fromColumns(ColumnEventLogSchema.parse(JSON.parse(json)));
}

function toColumns(log: EventLog): ColumnEventLog {
  const columns: ColumnEventLog = {
    version: log.version,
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
    columns.types += TYPE_CHARS[event.type];
    // testMs is roundTo2'd, so centi-ms is exact up to float noise
    const centiMs = Math.round(event.testMs * 100);
    columns.deltaCentiMs.push(centiMs - previous);
    previous = centiMs;

    const typeColumns = columns[event.type];
    const index = counts[event.type]++;
    const data = event.data as Record<string, unknown>;
    for (const key of Object.keys(data)) {
      typeColumns[key] ??= Array<null>(index).fill(null);
    }
    for (const [key, column] of Object.entries(typeColumns)) {
      column.push(data[key] ?? null);
    }
  }
  return columns;
}

/** Throws when the columns don't line up or a rebuilt event is invalid. */
function fromColumns(columns: ColumnEventLog): EventLog {
  if (columns.types.length !== columns.deltaCentiMs.length) {
    throw new Error("types and deltaCentiMs differ in length");
  }
  const counts = { keydown: 0, keyup: 0, timer: 0, input: 0, composition: 0 };
  let centiMs = 0;
  const events: unknown[] = [];
  for (let i = 0; i < columns.types.length; i++) {
    const type = TYPE_BY_CHAR[columns.types.charAt(i)] as TestEventType;
    const index = counts[type]++;
    centiMs += columns.deltaCentiMs[i] as number;
    const data: Record<string, unknown> = {};
    for (const [key, column] of Object.entries(columns[type])) {
      const value = column[index];
      if (value !== null && value !== undefined) data[key] = value;
    }
    events.push({ type, testMs: centiMs / 100, data });
  }
  for (const type of TYPES) {
    for (const [key, column] of Object.entries(columns[type])) {
      if (column.length !== counts[type]) {
        throw new Error(
          `${type}.${key} has ${column.length} values, expected ${counts[type]}`,
        );
      }
    }
  }
  return EventLogSchema.parse({
    version: columns.version,
    context: columns.context,
    events,
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  // chunked: spreading a large array into fromCharCode overflows the stack
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
