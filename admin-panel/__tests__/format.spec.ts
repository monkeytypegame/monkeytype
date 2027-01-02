import { describe, expect, it } from "vitest";
import { formatDuration } from "../src/lib/format";

describe("formatDuration", () => {
  it.each([
    [59.6, "0h 1m 0s"],
    [3599.6, "1h 0m 0s"],
    [3725, "1h 2m 5s"],
  ])("formats %s", (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });
});
