import { createRoot, createSignal } from "solid-js";
import { describe, expect, it } from "vitest";
import { useResourceWithPromise } from "../../src/ts/hooks/useResourceWithPromise";

describe("useResourceWithPromise", () => {
  it("settles callers already waiting when the resource becomes ready", async () => {
    const firstLoad = Promise.withResolvers<string>();
    const secondLoad = Promise.withResolvers<string>();
    const setup = createRoot((dispose) => {
      const [source, setSource] = createSignal(1);
      const [resource, waitForReady] = useResourceWithPromise(
        source,
        async (id) => (id === 1 ? firstLoad.promise : secondLoad.promise),
      );
      return { resource, waitForReady, setSource, dispose };
    });

    try {
      const waiting = setup.waitForReady();
      await Promise.resolve();
      setup.setSource(2);
      firstLoad.resolve("obsolete");
      secondLoad.resolve("current");

      await expect(
        Promise.race([
          waiting,
          new Promise((resolve) =>
            setTimeout(() => resolve("still waiting"), 0),
          ),
        ]),
      ).resolves.toBe("current");
      expect(setup.resource()).toBe("current");
    } finally {
      setup.dispose();
    }
  });
});
