import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { createMockApp } from "./__testData__/controller-test";

describe("app", () => {
  const mockApp = createMockApp();

  it.each([
    ["application/json", '{"a":1}'],
    ["application/x-www-form-urlencoded", "a=1"],
  ])("rejects compressed %s bodies", async (type, body) => {
    const { status } = await mockApp
      .post("/")
      .set("Content-Type", type)
      .set("Content-Encoding", "gzip")
      .serialize((it: unknown) => it as string)
      .send(gzipSync(body));

    expect(status).toBe(415);
  });

  it("includes requests with an invalid body in the rate limit", async () => {
    const send = async (): Promise<number> => {
      const { status, headers } = await mockApp
        .post("/")
        .set("Content-Type", "application/json")
        .send("{");
      expect(status).toBe(400);
      return Number(headers["x-ratelimit-remaining"]);
    };

    const remaining = await send();
    expect(await send()).toBe(remaining - 1);
  });
});
