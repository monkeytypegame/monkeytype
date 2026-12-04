import { describe, expect, it } from "vitest";
import type { KeyEventV1_1 } from "../src/types";
import {
  isRawLogV1_1,
  isValidUlid,
  parseRawLogV1_1,
  validateRawLogV1_1,
} from "../src/validate";
import { makeTestLog } from "./fixtures";

describe("validateRawLogV1_1", () => {
  it("accepts a valid v1.1 log with trailing null hold duration", () => {
    const log = makeTestLog();
    const res = validateRawLogV1_1(log);
    expect(res.ok).toBe(true);
    expect(isRawLogV1_1(log)).toBe(true);
    if (res.ok) {
      expect(res.value).toEqual(log);
    }
  });

  it("accepts an aborted log without resultId, with abortedAt, repeated Backspace, and sustained goal", () => {
    const log = makeTestLog({
      aborted: true,
      abortedAt: 165.4,
      resultId: undefined,
      goal: {
        mode: "time",
        mode2: 60,
        language: "english_1k",
        kind: "sustained",
      },
      target: "the end now later",
      events: [
        { t: 0, d: 55, code: "KeyT", key: "t" },
        { t: 45, d: 50, code: "KeyE", key: "e" },
        { t: 55, d: 50, code: "KeyH", key: "h" },
        { t: 110, d: 35, code: "Backspace", key: "Backspace", repeat: false },
        { t: 140, d: 35, code: "Backspace", key: "Backspace", repeat: true },
      ],
    });
    delete log.resultId;
    const parsed = parseRawLogV1_1(JSON.stringify(log));
    expect(parsed.aborted).toBe(true);
    expect(parsed.abortedAt).toBe(165.4);
    expect(parsed.resultId).toBeUndefined();
    expect(parsed.events[4]?.repeat).toBe(true);
    expect(parsed.goal.kind).toBe("sustained");

    const badAbort = validateRawLogV1_1({ ...log, abortedAt: -10 });
    expect(badAbort.ok).toBe(false);
  });

  it("allows same-poll-tick chords (equal consecutive timestamps)", () => {
    const events: KeyEventV1_1[] = [
      { t: 0, d: 60, code: "KeyT", key: "t" },
      { t: 0, d: 55, code: "KeyH", key: "h" },
      { t: 45, d: 50, code: "KeyE", key: "e" },
    ];
    const res = validateRawLogV1_1(makeTestLog({ target: "the", events }));
    expect(res.ok).toBe(true);
  });

  it("rejects v1 numeric version, wrong clock, and invalid platform", () => {
    const bad = {
      ...makeTestLog(),
      v: 1,
      clock: "performance.now",
      platform: "ios",
    };
    const res = validateRawLogV1_1(bad);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      const paths = res.issues.map((i) => i.path);
      expect(paths).toContain("v");
      expect(paths).toContain("clock");
      expect(paths).toContain("platform");
    }
  });

  it("rejects non-monotonic event timestamps and negative hold durations", () => {
    const bad = makeTestLog({
      events: [
        { t: 50, d: 40, code: "KeyT", key: "t" },
        { t: 40, d: -5, code: "KeyH", key: "h" },
      ],
    });
    const res = validateRawLogV1_1(bad);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      const paths = res.issues.map((i) => i.path);
      expect(paths).toContain("events[1].t");
      expect(paths).toContain("events[1].d");
    }
  });

  it("throws a descriptive error from parseRawLogV1_1 on malformed JSON or invalid schema", () => {
    expect(() => parseRawLogV1_1("{not json")).toThrow(
      /Invalid RawLogV1_1 JSON/,
    );
    expect(() => parseRawLogV1_1({ v: "1.0" })).toThrow(/Invalid RawLogV1_1:/);
  });

  it("validates canonical Crockford Base32 ULIDs", () => {
    expect(isValidUlid("01JDM8Z6N3K8Q7M4W2P9V1X0AB")).toBe(true);
    expect(isValidUlid("short")).toBe(false);
    expect(isValidUlid("01JDM8Z6N3K8Q7M4W2P9V1X0IL")).toBe(false); // I and L disallowed in Crockford Base32
  });
});
