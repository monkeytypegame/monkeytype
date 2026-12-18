import { describe, expect, it } from "vitest";
import { hashConfig } from "../../src/ts/tribe/config-hash";

describe("hashConfig", () => {
  // the tribe server's copy must give the same value (its
  // __tests__/utils/config-hash.test.ts), or every result fails its check
  it("gives the same value as the server", () => {
    expect(
      hashConfig({
        mode: "custom",
        funbox: ["mirror", "nospace"],
        minWpmCustomSpeed: undefined,
        customText: {
          text: ["the", "quick", "fox"],
          mode: "repeat",
          limit: { mode: "word", value: 3 },
        },
      }),
    ).toBe(5357246795374053);
  });
});
