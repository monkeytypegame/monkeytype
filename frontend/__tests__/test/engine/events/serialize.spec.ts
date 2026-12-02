import { describe, expect, it } from "vitest";
import { EventLog } from "../../../../src/ts/test/engine/events/types";
import {
  deserializeEventLog,
  parseSerializedEventLog,
  serializeEventLog,
} from "../../../../src/ts/test/engine/events/serialize";
import { log } from "./serialize-fixture";

describe("serialized event log", () => {
  it("round trips through JSON to the original log", () => {
    const json = JSON.stringify(serializeEventLog(log));
    expect(parseSerializedEventLog(JSON.parse(json))).toEqual(log);
  });

  it("stores the time since the previous event in hundredths of a ms", () => {
    expect(serializeEventLog(log).deltaCentiMs).toEqual([
      -1234, 1234, 0, 8007, 1003, 545, 2544, 87902, 100029, 0, 5799970,
    ]);
  });

  it("stores a char per event and a column per data field", () => {
    const serialized = serializeEventLog(log);
    expect(serialized.types).toBe("dtiuccittdt");
    expect(serialized.keydown).toEqual({
      code: ["KeyH", "NoCode3"],
      ctrl: [true, null],
      shift: [true, null],
      alt: [true, null],
      meta: [true, null],
    });
    expect(serialized.timer["drift"]).toEqual([null, 0.01, null, null]);
  });

  it("keeps deltas integer for float noise in testMs", () => {
    const noisy: EventLog = {
      ...log,
      events: [
        { type: "keydown", testMs: 0.1 + 0.2, data: { code: "KeyA" } },
        { type: "keyup", testMs: 1.005 * 3, data: { code: "KeyA" } },
      ],
    };
    const deltas = serializeEventLog(noisy).deltaCentiMs;
    expect(deltas.every((d) => Number.isInteger(d))).toBe(true);
  });

  it("rejects a row-format log", () => {
    expect(() => parseSerializedEventLog({ version: 1, ...log })).toThrow();
  });

  it("rejects columns that don't match the event count", () => {
    const serialized = serializeEventLog(log);
    serialized.keydown["code"] = ["KeyH"];
    expect(() => deserializeEventLog(serialized)).toThrow(
      "keydown.code has 1 values, expected 2",
    );
  });

  it("rejects an invalid rebuilt event", () => {
    const serialized = serializeEventLog(log);
    serialized.timer["event"] = ["start", "step", "bogus", "end"];
    expect(() => deserializeEventLog(serialized)).toThrow();
  });
});
