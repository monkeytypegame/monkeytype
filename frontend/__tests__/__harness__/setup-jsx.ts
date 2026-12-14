//extend expect with dom matchers
import "@testing-library/jest-dom";
import { afterEach, vi } from "vitest";

// jsdom has no ResizeObserver: components observing a size get one that never
// fires
globalThis.ResizeObserver ??= class {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
};

// reset config to defaults after each test, so a test's config can't leak
// into the next. Imported lazily, so config loads after the spec's mocks
afterEach(async () => {
  const { __testing } = await import("../../src/ts/config/testing");
  __testing.replaceConfig({});
});
