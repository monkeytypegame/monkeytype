import { MAX_PAGE_NUMBER } from "@monkeytype/schemas/util";
import { describe, expect, it } from "vitest";

import { LeaderboardSearchSchema } from "../../src/ts/states/leaderboard-selection";

describe("LeaderboardSearchSchema", () => {
  const parsePage = (page?: string): number | undefined =>
    LeaderboardSearchSchema.parse({ page }).page;

  it("reads the page", () => {
    expect(parsePage("3")).toBe(3);
  });

  it("caps huge pages", () => {
    expect(parsePage("9007199254740991")).toBe(MAX_PAGE_NUMBER);
    expect(parsePage("99999999999999999999")).toBe(MAX_PAGE_NUMBER);
  });

  it("drops invalid pages", () => {
    expect(parsePage()).toBeUndefined();
    expect(parsePage("0")).toBeUndefined();
    expect(parsePage("abc")).toBeUndefined();
  });
});
