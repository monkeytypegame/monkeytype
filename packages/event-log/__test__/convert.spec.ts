import { describe, expect, it } from "vitest";
import { EventLogV1 } from "../src/v1";
import { convert } from "../src/convert";
import { log } from "./fixture";

describe("convert", () => {
  it("converts v1 to v2 and back to the original", () => {
    expect(convert(convert(log, 2), 1)).toEqual(log);
  });

  it("returns a log already in the target version as is", () => {
    const v2 = convert(log, 2);
    expect(convert(log, 1)).toBe(log);
    expect(convert(v2, 2)).toBe(v2);
  });

  it("v2 stores the time since the previous event in hundredths of a ms", () => {
    const v2 = convert(log, 2);
    expect(v2.events.map((e) => e.deltaCentiMs)).toEqual([
      -1234, 1234, 0, 8007, 1003, 545, 2544, 87902, 100029, 0, 5799970,
    ]);
    expect(v2.events[0]).not.toHaveProperty("testMs");
  });

  it("v2 keeps deltas integer for float noise in testMs", () => {
    const noisy: EventLogV1 = {
      ...log,
      events: [
        { type: "keydown", testMs: 0.1 + 0.2, data: { code: "KeyA" } },
        { type: "keyup", testMs: 1.005 * 3, data: { code: "KeyA" } },
      ],
    };
    const deltas = convert(noisy, 2).events.map((e) => e.deltaCentiMs);
    expect(deltas.every((d) => Number.isInteger(d))).toBe(true);
  });
});
