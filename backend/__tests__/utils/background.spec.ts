import { describe, expect, it, vi } from "vitest";
import { runInBackground } from "../../src/utils/background";
import Logger from "../../src/utils/logger";

describe("runInBackground", () => {
  it("logs a failure instead of leaving the rejection unhandled", async () => {
    const error = vi.spyOn(Logger, "error").mockReturnThis();

    runInBackground("Saving", Promise.reject(new Error("too large")));

    await vi.waitFor(() =>
      expect(error).toHaveBeenCalledWith("Saving failed: too large"),
    );
  });
});
