import { describe, expect, it } from "vitest";

import { describePacket } from "../../src/ts/tribe/tribe-socket/packet-log";
import {
  encodePacket,
  type Packet,
} from "../../src/ts/tribe/tribe-socket/protocol/parser";

function toJson({ type, id, data }: Packet): string {
  return `${type}${id ?? ""}${data === undefined ? "" : JSON.stringify(data)}`;
}

const formats: [string, (packet: Packet) => unknown][] = [
  ["JSON", toJson],
  ["packed, as sent", encodePacket],
  ["packed, as received", (p) => Uint8Array.from(encodePacket(p)).buffer],
];

describe.each(formats)("describePacket: %s", (_name, encode) => {
  const describeMessage = (packet: Packet): unknown[] | undefined =>
    describePacket({ type: "message", data: encode(packet) });

  it("has the event and its data", () => {
    const data = ["room_chat_message", { message: "a ]\n[b" }];
    expect(describeMessage({ type: 2, nsp: "/", data })).toEqual([
      "2",
      ...data,
    ]);
    expect(describeMessage({ type: 2, nsp: "/", data: ["room_left"] })).toEqual(
      ["2", "room_left"],
    );
  });

  it("has the ack id", () => {
    const data = [{ serverTime: 5 }];
    expect(describeMessage({ type: 3, nsp: "/", id: 12, data })).toEqual([
      "312",
      ...data,
    ]);
  });

  it("leaves out socket.io's own packets", () => {
    expect(
      describeMessage({ type: 0, nsp: "/", data: { sid: "abc" } }),
    ).toBeUndefined();
    expect(describeMessage({ type: 1, nsp: "/" })).toBeUndefined();
  });
});

describe("describePacket", () => {
  it("shows engine.io packets by type", () => {
    expect(describePacket({ type: "ping" })).toEqual(["ping", undefined]);
  });
});
