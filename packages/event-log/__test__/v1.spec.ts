import { describe, expect, it } from "vitest";
import { convert } from "../src/convert";
import { EventLogV1Schema } from "../src/v1";
import { log } from "./fixture";

describe("EventLogV1Schema", () => {
  it("accepts a log", () => {
    expect(EventLogV1Schema.safeParse(log).success).toBe(true);
  });

  it("rejects a v2 log", () => {
    expect(EventLogV1Schema.safeParse(convert(log, 2)).success).toBe(false);
  });
});
