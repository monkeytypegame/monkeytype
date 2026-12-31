import { describe, it, expect } from "vitest";
import { createLimiter } from "../../src/utils/concurrency";

describe("createLimiter", () => {
  it("never runs more calls than allowed, and runs all of them", async () => {
    const limit = createLimiter(3);
    let running = 0;
    let maxRunning = 0;

    const results = await Promise.all(
      Array.from({ length: 20 }, async (_, i) =>
        limit(async () => {
          maxRunning = Math.max(maxRunning, ++running);
          await new Promise((resolve) => setImmediate(resolve));
          running--;
          return i;
        }),
      ),
    );

    expect(maxRunning).toBe(3);
    expect(results).toEqual(Array.from({ length: 20 }, (_, i) => i));
  });

  it("starts waiting calls in order", async () => {
    const limit = createLimiter(1);
    const started: number[] = [];

    await Promise.all(
      [1, 2, 3].map(async (it) =>
        limit(async () => {
          started.push(it);
        }),
      ),
    );

    expect(started).toEqual([1, 2, 3]);
  });

  it("frees the place of a call that fails", async () => {
    const limit = createLimiter(1);

    await expect(
      limit(async () => Promise.reject(new Error("failed"))),
    ).rejects.toThrow("failed");

    expect(await limit(async () => "ok")).toBe("ok");
  });
});
