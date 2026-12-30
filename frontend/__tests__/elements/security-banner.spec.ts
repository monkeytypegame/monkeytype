import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("security banner", () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 30) });
  });
  afterEach(() => vi.useRealTimers());

  // like a page load
  async function load(): Promise<
    typeof import("../../src/ts/states/banners") &
      typeof import("../../src/ts/elements/security-banner")
  > {
    vi.resetModules();
    const banner = await import("../../src/ts/elements/security-banner");
    const banners = await import("../../src/ts/states/banners");
    banner.showIfNotClosedBefore();
    return { ...banner, ...banners };
  }

  it("shows until it's closed, then never again", async () => {
    await load();
    const { getBanners, removeBanner } = await load();
    expect(getBanners()).toHaveLength(1);

    removeBanner(getBanners()[0]?.id as number);

    const afterClosing = await load();
    expect(afterClosing.getBanners()).toHaveLength(0);
    // still hides the merch banner
    expect(afterClosing.isRunning()).toBe(true);
  });

  it("can be closed", async () => {
    const { getBanners } = await load();
    expect(getBanners()[0]?.important).toBeUndefined();
  });

  it("stops showing in february", async () => {
    vi.setSystemTime(Date.UTC(2027, 0, 31, 23));
    expect((await load()).getBanners()).toHaveLength(1);

    vi.setSystemTime(Date.UTC(2027, 1, 1));
    const ended = await load();
    expect(ended.getBanners()).toHaveLength(0);
    expect(ended.isRunning()).toBe(false);
  });
});
