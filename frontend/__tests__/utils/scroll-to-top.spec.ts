import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import { scrollToTop } from "../../src/ts/utils/misc";

describe("scrollToTop", () => {
  let scrollToSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        "setTimeout",
        "clearTimeout",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "performance",
      ],
    });
    scrollToSpy = vi.fn();
    window.scrollTo = scrollToSpy as unknown as typeof window.scrollTo;
    setScrollY(1000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("animates to the top over multiple frames and ends at 0", () => {
    scrollToTop();
    vi.advanceTimersByTime(500);

    expect(scrollToSpy.mock.calls.length).toBeGreaterThan(1);

    const tops = scrollToSpy.mock.calls.map((call) => call[1] as number);
    expect(tops[0]).toBeLessThan(1000);
    expect(tops.at(-1)).toBe(0);

    for (let i = 1; i < tops.length; i++) {
      expect(tops[i]).toBeLessThanOrEqual(tops[i - 1] as number);
    }
  });

  it("does nothing when already at the top", () => {
    setScrollY(0);

    scrollToTop();
    vi.advanceTimersByTime(500);

    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it("stops scrolling when the returned cancel function is called", () => {
    const cancel = scrollToTop();
    vi.advanceTimersByTime(50);
    const callsBeforeCancel = scrollToSpy.mock.calls.length;

    cancel();
    vi.advanceTimersByTime(500);

    expect(scrollToSpy.mock.calls.length).toBe(callsBeforeCancel);
  });

  it("stops scrolling when the user starts scrolling", () => {
    scrollToTop();
    vi.advanceTimersByTime(50);
    const callsBeforeWheel = scrollToSpy.mock.calls.length;

    window.dispatchEvent(new Event("wheel"));
    vi.advanceTimersByTime(500);

    expect(scrollToSpy.mock.calls.length).toBeLessThanOrEqual(
      callsBeforeWheel + 1,
    );
  });

  function setScrollY(value: number): void {
    Object.defineProperty(window, "scrollY", {
      value,
      writable: true,
      configurable: true,
    });
  }
});
