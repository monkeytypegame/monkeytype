import { describe, expect, it } from "vitest";
import { isCompressedEventLog } from "../../src/event-log";

describe("isCompressedEventLog", () => {
  it("accepts a string with the MTEVENTLOG// prefix", () => {
    expect(isCompressedEventLog("MTEVENTLOG//H4sI")).toBe(true);
  });

  it("rejects plain event log JSON", () => {
    expect(isCompressedEventLog('{"context": {}, "events": []}')).toBe(false);
  });
});
