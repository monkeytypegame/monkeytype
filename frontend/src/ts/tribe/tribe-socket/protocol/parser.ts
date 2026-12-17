// copied from monkeytype-tribe's src/protocol/parser.ts: change both together
import { PackReader, PackWriter } from "./codec";

/**
 * A socket.io parser (the `parser` option of both server and client) that
 * sends every packet as one binary message. A packet is a header byte (its
 * type and which parts follow), then the ack id, the namespace and the data.
 * A client and server with different parsers can't talk at all.
 */

const CONNECT = 0;
const DISCONNECT = 1;
const EVENT = 2;
const ACK = 3;
const CONNECT_ERROR = 4;

const TYPE_MASK = 0x07;
const HAS_ID = 0x08;
const HAS_NAMESPACE = 0x10;
const HAS_DATA = 0x20;
const KNOWN_BITS = TYPE_MASK | HAS_ID | HAS_NAMESPACE | HAS_DATA;

export type Packet = {
  type: number;
  nsp: string;
  data?: unknown;
  id?: number;
};

// socket.io's own events: a client must not be able to send them
const RESERVED_EVENTS = new Set([
  "connect",
  "connect_error",
  "disconnect",
  "disconnecting",
  "newListener",
  "removeListener",
]);

export const protocol = 5;

const writer = new PackWriter();

export function encodePacket(packet: Packet): Uint8Array {
  const { type, nsp, id, data } = packet;
  const hasId = id !== undefined && id !== null;
  const hasData = data !== undefined && data !== null;
  const hasNamespace = nsp !== undefined && nsp !== "/";
  writer.reset();
  writer.byte(
    type |
      (hasId ? HAS_ID : 0) |
      (hasNamespace ? HAS_NAMESPACE : 0) |
      (hasData ? HAS_DATA : 0),
  );
  if (hasId) writer.number(id);
  if (hasNamespace) writer.key(nsp);
  if (hasData) {
    if (type === EVENT) {
      const [event, ...args] = data as [string, ...unknown[]];
      writer.arrayHeader(args.length + 1);
      writer.key(event);
      for (const arg of args) writer.value(arg);
    } else {
      writer.value(data);
    }
  }
  return writer.finish();
}

export function decodePacket(bytes: Uint8Array): Packet {
  const reader = new PackReader(bytes);
  const header = reader.byte();
  if ((header & ~KNOWN_BITS) !== 0) throw new Error("unknown packet header");
  const type = header & TYPE_MASK;
  const packet: Packet = { type, nsp: "/" };
  if ((header & HAS_ID) !== 0) {
    const id = reader.value();
    if (typeof id !== "number" || !Number.isInteger(id) || id < 0) {
      throw new Error("invalid packet id");
    }
    packet.id = id;
  }
  if ((header & HAS_NAMESPACE) !== 0) packet.nsp = reader.key();
  if ((header & HAS_DATA) !== 0) {
    packet.data = type === EVENT ? readEvent(reader) : reader.value();
  }
  if (!reader.done) throw new Error("bytes left after the packet");
  if (!isValidData(type, packet.data)) throw new Error("invalid payload");
  return packet;
}

function readEvent(reader: PackReader): unknown[] {
  const size = reader.arraySize(reader.byte());
  if (size === undefined || size === 0) throw new Error("invalid event");
  const data: unknown[] = [reader.key()];
  for (let i = 1; i < size; i++) data.push(reader.value());
  return data;
}

function isObject(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidData(type: number, data: unknown): boolean {
  switch (type) {
    case CONNECT:
      return data === undefined || isObject(data);
    case DISCONNECT:
      return data === undefined;
    case CONNECT_ERROR:
      return typeof data === "string" || isObject(data);
    case EVENT:
      return Array.isArray(data) && !RESERVED_EVENTS.has(data[0] as string);
    case ACK:
      return Array.isArray(data);
    default:
      return false;
  }
}

export class Encoder {
  encode(packet: Packet): Uint8Array[] {
    return [encodePacket(packet)];
  }
}

type Listener = (packet: Packet) => void;

/** One per connection. socket.io listens for "decoded". */
export class Decoder {
  private listeners: Listener[] = [];

  on(_event: "decoded", listener: Listener): this {
    this.listeners.push(listener);
    return this;
  }

  off(_event: "decoded", listener: Listener): this {
    this.listeners = this.listeners.filter((l) => l !== listener);
    return this;
  }

  removeListener(event: "decoded", listener: Listener): this {
    return this.off(event, listener);
  }

  /** Throws on a malformed packet: socket.io closes that connection. */
  add(data: unknown): void {
    const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
    if (!(bytes instanceof Uint8Array)) {
      throw new Error("expected a binary packet");
    }
    const packet = decodePacket(bytes);
    for (const listener of this.listeners) listener(packet);
  }

  destroy(): void {
    // no half-received packets to drop: every packet is one message
  }
}
