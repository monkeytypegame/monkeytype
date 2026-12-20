import { afterEach, describe, expect, it, vi } from "vitest";
import { releaseTabLock, takeTabLock } from "../../src/ts/tribe/tab-lock";

// one browser's locks, shared by its tabs: ifAvailable only, like tab-lock
function fakeLocks(): LockManager {
  const held = new Set<string>();
  return {
    request: async (
      name: string,
      _options: LockOptions,
      callback: (lock: Lock | null) => Promise<void>,
    ) => {
      if (held.has(name)) {
        await callback(null);
        return;
      }
      held.add(name);
      try {
        await callback({ name, mode: "exclusive" });
      } finally {
        held.delete(name);
      }
    },
  } as unknown as LockManager;
}

// each tab is its own module instance
async function newTab(): Promise<typeof import("../../src/ts/tribe/tab-lock")> {
  vi.resetModules();
  return import("../../src/ts/tribe/tab-lock");
}

describe("tab lock", () => {
  afterEach(() => {
    releaseTabLock();
  });

  it("the first tab gets it, a second doesn't until the first lets go", async () => {
    const locks = fakeLocks();
    const first = await newTab();
    const second = await newTab();
    expect(await first.takeTabLock(locks)).toBe(true);
    expect(await second.takeTabLock(locks)).toBe(false);
    // the tab that has it keeps it
    expect(await first.takeTabLock(locks)).toBe(true);

    first.releaseTabLock();
    // the lock is let go once its callback settles
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await second.takeTabLock(locks)).toBe(true);
    expect(await first.takeTabLock(locks)).toBe(false);
    second.releaseTabLock();
  });

  it("releasing without the lock does nothing", () => {
    expect(() => releaseTabLock()).not.toThrow();
  });

  it("browsers without navigator.locks always get it", async () => {
    expect(await takeTabLock(null)).toBe(true);
  });
});
