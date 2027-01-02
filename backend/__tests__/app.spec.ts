import { gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { createMockApp } from "./__testData__/controller-test";
import * as Prometheus from "../src/utils/prometheus";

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

  it("rejects bodies over the size limit, readable for browsers", async () => {
    const { status, headers, body } = await mockApp
      .post("/results")
      .send({ text: "a".repeat(100 * 1024) });

    expect(status).toBe(413);
    expect(headers["access-control-allow-origin"]).toBe("*");
    expect(body.message).toBe("Request is too large");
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

  it("counts validation errors by client version", async () => {
    const record = vi.spyOn(Prometheus, "recordClientErrorByVersion");

    await mockApp
      .get("/public/speedHistogram")
      .set("x-client-version", "2027.01.01_19.31_170c6d2")
      .expect(422);

    expect(record).toHaveBeenCalledExactlyOnceWith("2027.01.01_19.31_170c6d2");
    record.mockRestore();
  });
});
