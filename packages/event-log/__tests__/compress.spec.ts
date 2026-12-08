import { randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { EventLog } from "@monkeytype/schemas/event-log";
import type { CompressedEventLog } from "@monkeytype/schemas/event-log";
import {
  compressEventLog,
  decompressEventLog,
  MAX_COMPRESSED_EVENT_LOG_BYTES,
  MAX_DECOMPRESSED_EVENT_LOG_BYTES,
} from "../src/compress";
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

  it("rejects more gzip bytes than MAX_COMPRESSED_EVENT_LOG_BYTES", async () => {
    // random bytes don't compress: the gzip is just over the cap
    const bytes = randomBytes(MAX_COMPRESSED_EVENT_LOG_BYTES);
    const tooBig = `MTEVENTLOG//${gzipSync(bytes).toString("base64")}`;
    await expect(decompressEventLog(tooBig)).rejects.toThrow(
      `> ${MAX_COMPRESSED_EVENT_LOG_BYTES} bytes`,
    );
  });

  it("stops gunzipping past MAX_DECOMPRESSED_EVENT_LOG_BYTES (zip bomb)", async () => {
    const bomb = `MTEVENTLOG//${gzipSync(Buffer.alloc(MAX_DECOMPRESSED_EVENT_LOG_BYTES + 1)).toString("base64")}`;
    await expect(decompressEventLog(bomb)).rejects.toThrow(
      `decompressed size > ${MAX_DECOMPRESSED_EVENT_LOG_BYTES} bytes`,
    );
  });

  it("stops a zip bomb that passes the compressed cap after about the decompressed cap", async () => {
    // 16 MB of zeros gzips to ~16 KB: through the compressed cap, 32x the
    // decompressed cap once unzipped
    const gzipped = gzipSync(Buffer.alloc(16 * 1024 * 1024));
    expect(gzipped.length).toBeLessThanOrEqual(MAX_COMPRESSED_EVENT_LOG_BYTES);

    // count what the gunzip stream actually produces
    let produced = 0;
    class CountingDecompressionStream extends DecompressionStream {
      #counted = super.readable.pipeThrough(
        new TransformStream({
          transform(chunk, controller) {
            produced += chunk.length;
            controller.enqueue(chunk);
          },
        }),
      );
      override get readable(): DecompressionStream["readable"] {
        return this.#counted;
      }
    }
    vi.stubGlobal("DecompressionStream", CountingDecompressionStream);
    try {
      await expect(
        decompressEventLog(`MTEVENTLOG//${gzipped.toString("base64")}`),
      ).rejects.toThrow(
        `decompressed size > ${MAX_DECOMPRESSED_EVENT_LOG_BYTES} bytes`,
      );
    } finally {
      vi.unstubAllGlobals();
    }
    // streamed: stopped within a few chunks of the cap, not after 16 MB
    expect(produced).toBeGreaterThan(MAX_DECOMPRESSED_EVENT_LOG_BYTES);
    expect(produced).toBeLessThan(
      MAX_DECOMPRESSED_EVENT_LOG_BYTES + 256 * 1024,
    );
  });
});
