import {
  COMPRESSED_EVENT_LOG_PREFIX,
  type ColumnEventLog,
  ColumnEventLogSchema,
  type CompressedEventLog,
  type EventLog,
  EventLogSchema,
  type TestEventType,
} from "@monkeytype/schemas/event-log";

// Event log ⇄ `CompressedEventLog`: rows → columns → JSON → gzip → base64,
// behind the `MTEVENTLOG//` marker. Web APIs only (CompressionStream, atob),
// so the browser and the anticheat share it.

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

/** Checks the marker only: whether it decodes is up to `decompressEventLog`. */
export function isCompressedEventLog(
  value: string,
): value is CompressedEventLog {
  return value.startsWith(COMPRESSED_EVENT_LOG_PREFIX);
}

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

/** cap on the gzip bytes, after the marker (a 350 wpm time 60 log is ~17 KB) */
export const MAX_COMPRESSED_EVENT_LOG_BYTES = 32 * 1024;
/**
 * cap on the gunzipped JSON: the zip-bomb guard (a 350 wpm time 60 log is
 * ~120 KB). Honest logs compress ~7x, so the compressed cap is hit first.
 */
export const MAX_DECOMPRESSED_EVENT_LOG_BYTES = 512 * 1024;

/**
 * Throws an `Error` naming the step that failed: marker, compressed size,
 * gunzip (including past `MAX_DECOMPRESSED_EVENT_LOG_BYTES`), JSON, or decode
 * (the column schema, the column lengths, every rebuilt event).
 */
export async function decompressEventLog(
  compressed: string,
): Promise<EventLog> {
  if (!isCompressedEventLog(compressed)) {
    throw new Error(
      `Not a compressed event log: no ${COMPRESSED_EVENT_LOG_PREFIX} prefix`,
    );
  }

  let gzipped: Uint8Array<ArrayBuffer>;
  try {
    gzipped = base64ToBytes(
      compressed.slice(COMPRESSED_EVENT_LOG_PREFIX.length),
    );
  } catch (e) {
    throw new Error(`base64 decode failed: ${errorMessage(e)}`);
  }
  if (gzipped.length > MAX_COMPRESSED_EVENT_LOG_BYTES) {
    throw new Error(
      `compressed size ${gzipped.length} > ${MAX_COMPRESSED_EVENT_LOG_BYTES} bytes`,
    );
  }

  let json: string;
  try {
    json = await gunzip(gzipped, MAX_DECOMPRESSED_EVENT_LOG_BYTES);
  } catch (e) {
    throw new Error(`gunzip failed: ${errorMessage(e)}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (e) {
    throw new Error(`JSON parse failed: ${errorMessage(e)}`);
  }

  try {
    return fromColumns(ColumnEventLogSchema.parse(parsed));
  } catch (e) {
    throw new Error(`decode failed: ${errorMessage(e)}`);
  }
}

/** Reads the stream itself so it can stop as soon as the output passes `maxBytes`. */
async function gunzip(
  bytes: Uint8Array<ArrayBuffer>,
  maxBytes: number,
): Promise<string> {
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"))
    .getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error(`decompressed size > ${maxBytes} bytes`);
    }
    chunks.push(value);
  }
  const decoder = new TextDecoder();
  return (
    chunks.map((chunk) => decoder.decode(chunk, { stream: true })).join("") +
    decoder.decode()
  );
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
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
  const totals = { keydown: 0, keyup: 0, timer: 0, input: 0, composition: 0 };
  for (const char of columns.types) {
    totals[TYPE_BY_CHAR[char] as TestEventType]++;
  }
  for (const type of TYPES) {
    for (const [key, column] of Object.entries(columns[type])) {
      if (column.length !== totals[type]) {
        throw new Error(
          `${type}.${key} has ${column.length} values, expected ${totals[type]}`,
        );
      }
    }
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
