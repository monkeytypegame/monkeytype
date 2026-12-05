import { gunzipSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { EventLog } from "@monkeytype/schemas/event-log";
import type { CompressedEventLog } from "@monkeytype/schemas/event-log";
import { compressEventLog, decompressEventLog } from "../src/compress";
import { log } from "./compress-fixture";

type Columns = {
  types: string;
  deltaCentiMs: number[];
  [type: string]: unknown;
};

async function columnsOf(log: EventLog): Promise<Columns> {
  const compressed = await compressEventLog(log);
  const gzipped = Buffer.from(
    compressed.slice("MTEVENTLOG//".length),
    "base64",
  );
  return JSON.parse(gunzipSync(gzipped).toString("utf8")) as Columns;
}

function compressColumns(columns: unknown): CompressedEventLog {
  return `MTEVENTLOG//${gzipSync(JSON.stringify(columns)).toString("base64")}`;
}

describe("compressed event log", () => {
  it("round trips to the original log", async () => {
    const compressed = await compressEventLog(log);
    expect(compressed.startsWith("MTEVENTLOG//")).toBe(true);
    expect(await decompressEventLog(compressed)).toEqual(log);
  });

  it("is plain base64 of the marker bytes then the gzip bytes", async () => {
    const bytes = Buffer.from(await compressEventLog(log), "base64");
    expect([...bytes.subarray(0, 11)]).toEqual([
      0x31, 0x31, 0x15, 0x10, 0xd4, 0xcb, 0x38, 0x6f, 0xff, 0x1f, 0x8b,
    ]);
  });

  it("stores the time since the previous event in hundredths of a ms", async () => {
    expect((await columnsOf(log)).deltaCentiMs).toEqual([
      -1234, 1234, 0, 8007, 1003, 545, 2544, 87902, 100029, 0, 5799970,
    ]);
  });

  it("stores a char per event and a column per data field", async () => {
    const columns = await columnsOf(log);
    expect(columns.types).toBe("dtiuccittdt");
    expect(columns["keydown"]).toEqual({
      code: ["KeyH", "NoCode3"],
      ctrl: [true, null],
      shift: [true, null],
      alt: [true, null],
      meta: [true, null],
    });
    expect((columns["timer"] as Record<string, unknown>)["drift"]).toEqual([
      null,
      0.01,
      null,
      null,
    ]);
  });

  it("keeps deltas integer for float noise in testMs", async () => {
    const noisy: EventLog = {
      ...log,
      events: [
        { type: "keydown", testMs: 0.1 + 0.2, data: { code: "KeyA" } },
        { type: "keyup", testMs: 1.005 * 3, data: { code: "KeyA" } },
      ],
    };
    const deltas = (await columnsOf(noisy)).deltaCentiMs;
    expect(deltas.every((d) => Number.isInteger(d))).toBe(true);
  });

  it("rejects a string without the prefix", async () => {
    const compressed = await compressEventLog(log);
    await expect(
      decompressEventLog(
        compressed.slice("MTEVENTLOG//".length) as CompressedEventLog,
      ),
    ).rejects.toThrow("no MTEVENTLOG// prefix");
  });

  it("rejects a row-format log", async () => {
    await expect(decompressEventLog(compressColumns(log))).rejects.toThrow(
      "decode failed",
    );
  });

  it("rejects columns that don't match the event count", async () => {
    const columns = await columnsOf(log);
    (columns["keydown"] as Record<string, unknown>)["code"] = ["KeyH"];
    await expect(decompressEventLog(compressColumns(columns))).rejects.toThrow(
      "keydown.code has 1 values, expected 2",
    );
  });

  it("rejects an invalid rebuilt event", async () => {
    const columns = await columnsOf(log);
    (columns["timer"] as Record<string, unknown>)["event"] = [
      "start",
      "step",
      "bogus",
      "end",
    ];
    await expect(decompressEventLog(compressColumns(columns))).rejects.toThrow(
      "decode failed",
    );
  });

  it("rejects bytes that aren't gzip", async () => {
    const notGzip = `MTEVENTLOG//${Buffer.from("hello").toString("base64")}`;
    await expect(decompressEventLog(notGzip)).rejects.toThrow("gunzip failed");
  });

  it("rejects gzip that isn't JSON", async () => {
    const notJson = `MTEVENTLOG//${gzipSync("{nope").toString("base64")}`;
    await expect(decompressEventLog(notJson)).rejects.toThrow(
      "JSON parse failed",
    );
  });

  it("rejects more gzip bytes than maxCompressedBytes", async () => {
    const compressed = await compressEventLog(log);
    const size = Buffer.from(
      compressed.slice("MTEVENTLOG//".length),
      "base64",
    ).length;
    await expect(
      decompressEventLog(compressed, { maxCompressedBytes: size - 1 }),
    ).rejects.toThrow(`compressed size ${size} > ${size - 1} bytes`);
    await expect(
      decompressEventLog(compressed, { maxCompressedBytes: size }),
    ).resolves.toEqual(log);
  });

  it("stops gunzipping past maxDecompressedBytes (zip bomb)", async () => {
    const bomb = `MTEVENTLOG//${gzipSync(Buffer.alloc(5 * 1024 * 1024)).toString("base64")}`;
    await expect(
      decompressEventLog(bomb, { maxDecompressedBytes: 4 * 1024 * 1024 }),
    ).rejects.toThrow("decompressed size > 4194304 bytes");
  });
});
