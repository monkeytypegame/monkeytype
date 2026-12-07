import { describe, expect, it } from "vitest";
import { EventLog } from "@monkeytype/schemas/event-log";
import { decompressEventLog } from "@monkeytype/event-log/compress";
import { CompletedEvent } from "@monkeytype/schemas/results";
import { getEventLogUpload } from "../../src/ts/test/saved-event-log";

const config = { enabled: true, minWpm: 130, keys: ["time60"] };
const result = {
  mode: "time",
  mode2: "60",
  language: "english",
  wpm: 140,
  acc: 97,
  funbox: [],
  stopOnLetter: false,
  bailedOut: false,
} as unknown as CompletedEvent;

const eventLog: EventLog = {
  version: 1,
  context: {
    targetWords: ["hi"],
    mode: "time",
    mode2: "60",
    bailedOut: false,
    hasKorean: false,
  },
  events: [
    { type: "keydown", testMs: -3.5, data: { code: "KeyH" } },
    { type: "timer", testMs: 0, data: { event: "start", timer: 0, date: 5 } },
    { type: "keyup", testMs: 70.25, data: { code: "KeyH" } },
  ],
};

describe("getEventLogUpload", () => {
  it("sends a qualifying result's log compressed", async () => {
    const upload = await getEventLogUpload(result, eventLog, config);
    if (upload === undefined) throw new Error("expected an upload");
    expect(await decompressEventLog(upload)).toEqual(eventLog);
  });

  it("sends nothing for a result below the minimum speed", async () => {
    expect(
      await getEventLogUpload({ ...result, wpm: 120 }, eventLog, config),
    ).toBeUndefined();
  });

  it("sends nothing when disabled", async () => {
    expect(
      await getEventLogUpload(result, eventLog, { ...config, enabled: false }),
    ).toBeUndefined();
  });

  it("sends nothing before the configuration loaded", async () => {
    expect(
      await getEventLogUpload(result, eventLog, undefined),
    ).toBeUndefined();
  });
});
