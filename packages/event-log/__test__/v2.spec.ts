import { describe, expect, it } from "vitest";
import { convert } from "../src/convert";
import { EventLogV2Schema } from "../src/v2";
import { log } from "./fixture";

describe("EventLogV2Schema", () => {
  it("accepts a converted log", () => {
    expect(EventLogV2Schema.safeParse(convert(log, 2)).success).toBe(true);
  });

  it("rejects a v1 log", () => {
    expect(EventLogV2Schema.safeParse(log).success).toBe(false);
  });
});
