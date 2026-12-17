import type { Socket } from "socket.io-client";

import { nativeLog } from "../../utils/logger";
import { decodePacket } from "./protocol/parser";

type RawPacket = { type: string; data?: unknown };

/**
 * What to log for a raw packet, JSON or packed: for events and replies the
 * socket.io type with the ack id, then the event name and data. Undefined for
 * socket.io's own packets (eg. connect).
 */
export function describePacket({
  type,
  data,
}: RawPacket): unknown[] | undefined {
  if (type !== "message" || data === undefined) return [type, data];

  if (typeof data === "string") {
    const match = /^(\d+)(\[.*\])$/.exec(data);
    if (match?.[1] === undefined || match[2] === undefined) return undefined;
    return [match[1], ...(JSON.parse(match[2]) as unknown[])];
  }

  const packet = decodePacket(
    data instanceof ArrayBuffer ? new Uint8Array(data) : (data as Uint8Array),
  );
  if (!Array.isArray(packet.data)) return undefined;
  return [`${packet.type}${packet.id ?? ""}`, ...(packet.data as unknown[])];
}

function log(label: string, color: string, raw: RawPacket): void {
  let description: unknown[] | undefined;
  try {
    description = describePacket(raw);
  } catch (e) {
    // thrown from here, it would stop the packet itself
    description = ["unreadable packet", raw.data, e];
  }
  if (description === undefined) return;
  nativeLog(
    `%c${label}`,
    `background:${color};padding:0 5px;border-radius:10px`,
    ...description,
  );
}

/** Logs every packet of the current connection. */
export function logPackets(engine: Socket["io"]["engine"]): void {
  engine.on("packet", (packet) => {
    log("TI", "red", packet);
  });
  engine.on("packetCreate", (packet) => {
    log("TO", "blue", packet);
  });
}
