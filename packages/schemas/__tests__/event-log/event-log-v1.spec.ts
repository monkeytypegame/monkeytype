import { describe, expect, it } from "vitest";
import { EventLog } from "../../src/event-log";
import { fromV1, parseEventLogV1, toV1 } from "../../src/event-log-v1";
import { log } from "./fixture";

describe("v1", () => {
  it("round trips through JSON to the original log", () => {
    const json = JSON.stringify(toV1(log));
    expect(parseEventLogV1(JSON.parse(json))).toEqual(log);
  });

  it("stores the time since the previous event in hundredths of a ms", () => {
    expect(toV1(log).deltaCentiMs).toEqual([
      -1234, 1234, 0, 8007, 1003, 545, 2544, 87902, 100029, 0, 5799970,
    ]);
  });

  it("stores a char per event and a column per data field", () => {
    const v1 = toV1(log);
    expect(v1.types).toBe("dtiuccittdt");
    expect(v1.keydown).toEqual({
      code: ["KeyH", "NoCode3"],
      ctrl: [true, null],
      shift: [true, null],
      alt: [true, null],
      meta: [true, null],
    });
    expect(v1.timer["drift"]).toEqual([null, 0.01, null, null]);
  });

  it("keeps deltas integer for float noise in testMs", () => {
    const noisy: EventLog = {
      ...log,
      events: [
        { type: "keydown", testMs: 0.1 + 0.2, data: { code: "KeyA" } },
        { type: "keyup", testMs: 1.005 * 3, data: { code: "KeyA" } },
      ],
    };
    const deltas = toV1(noisy).deltaCentiMs;
    expect(deltas.every((d) => Number.isInteger(d))).toBe(true);
  });

  it("rejects a row-format log", () => {
    expect(() => parseEventLogV1({ version: 1, ...log })).toThrow();
  });

  it("rejects columns that don't match the event count", () => {
    const v1 = toV1(log);
    v1.keydown["code"] = ["KeyH"];
    expect(() => fromV1(v1)).toThrow("keydown.code has 1 values, expected 2");
  });

  it("rejects an invalid rebuilt event", () => {
    const v1 = toV1(log);
    v1.timer["event"] = ["start", "step", "bogus", "end"];
    expect(() => fromV1(v1)).toThrow();
  });
});
