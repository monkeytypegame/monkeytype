import { describe, expect, it } from "vitest";

import { NAMES } from "../../src/ts/tribe/tribe-socket/protocol/names";
import {
  Decoder,
  decodePacket,
  encodePacket,
  type Packet,
} from "../../src/ts/tribe/tribe-socket/protocol/parser";

const toHex = (bytes: Uint8Array): string =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");

describe("packed packets", () => {
  const tick: Packet = {
    type: 2,
    nsp: "/",
    data: [
      "room_race_tick",
      { users: { abc: { p: [1, 3, 400], s: { wpm: 80, acc: 66.67 } } } },
    ],
  };

  it("has the server's bytes", () => {
    // monkeytype-tribe's parser.test.ts has the same two values: when they
    // change there, the copy in protocol/ is out of date
    expect(toHex(encodePacket(tick))).toBe(
      "229200810181a36162638202930103cd01900382065008cb4050aae147ae147b",
    );
    expect(hash(NAMES.join())).toBe(3196683245);
  });

  it("reads back what was sent", () => {
    const packets: Packet[] = [
      tick,
      { type: 0, nsp: "/", data: { ticket: "a.b.c" } },
      { type: 2, nsp: "/", id: 7, data: ["room_join", { roomId: "é🐵" }] },
    ];
    for (const packet of packets) {
      expect(decodePacket(encodePacket(packet))).toEqual(packet);
    }
  });

  it("reads the ArrayBuffer a browser receives", () => {
    const decoded: Packet[] = [];
    const decoder = new Decoder().on("decoded", (packet) => {
      decoded.push(packet);
    });
    decoder.add(Uint8Array.from(encodePacket(tick)).buffer);
    expect(decoded).toEqual([tick]);
    expect(() => decoder.add('2["room_left"]')).toThrow("binary");
  });
});

function hash(text: string): number {
  let result = 0;
  for (const char of text) {
    result = (result * 31 + (char.codePointAt(0) ?? 0)) % 4294967291;
  }
  return result;
}
