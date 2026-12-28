import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { timer, tribe } = vi.hoisted(() => ({
  timer: { complete: (): void => undefined },
  tribe: { isTribeTest: false },
}));
vi.mock("../../../src/ts/states/tribe", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isTribeTest: () => tribe.isTribeTest,
}));
vi.mock("animejs", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createTimer: (options: { onComplete: () => void }) => {
    timer.complete = options.onComplete;
    return { duration: 0, play: vi.fn(), restart: vi.fn(), reset: vi.fn() };
  },
}));

import { liveStats } from "../../../src/ts/test/engine/state";
import * as TestTimer from "../../../src/ts/test/engine/test-timer";
import {
  logTestEvent,
  resetTestEvents,
} from "../../../src/ts/test/engine/events/data";

const START = 1000;

function tickAt(elapsedMs: number): void {
  vi.spyOn(performance, "now").mockReturnValue(START + elapsedMs);
  timer.complete();
}

describe("test-timer", () => {
  beforeEach(async () => {
    await TestTimer.start(START, { onFinish: vi.fn(), onFail: vi.fn() });
  });

  afterEach(() => {
    TestTimer.clear();
    vi.restoreAllMocks();
  });

  it("counts a tick that lands a float error short of the second", () => {
    tickAt(1000);
    expect(liveStats.seconds).toBe(1);

    tickAt(2000 - 1e-6);
    expect(liveStats.seconds).toBe(2);
  });

  it("skips to the current second after missed ticks", () => {
    tickAt(3010);
    expect(liveStats.seconds).toBe(3);
  });
});

describe("test-timer: nothing typed", () => {
  const onFinish = vi.fn();

  beforeEach(async () => {
    resetTestEvents();
    onFinish.mockClear();
    await TestTimer.start(START, { onFinish, onFail: vi.fn() });
  });

  afterEach(() => {
    TestTimer.clear();
    tribe.isTribeTest = false;
    vi.restoreAllMocks();
  });

  it("finishes a tribe race with nothing typed after 3 seconds", () => {
    tribe.isTribeTest = true;
    tickAt(2000);
    expect(onFinish).not.toHaveBeenCalled();
    tickAt(3000);
    expect(onFinish).toHaveBeenCalledOnce();
  });

  it("leaves other tests alone", () => {
    tickAt(3000);
    tickAt(4000);
    expect(onFinish).not.toHaveBeenCalled();
  });

  it("an IME composing the first word counts as typing", () => {
    tribe.isTribeTest = true;
    logTestEvent("composition", START + 500, { event: "start", wordIndex: 0 });
    tickAt(3000);
    expect(onFinish).not.toHaveBeenCalled();
  });
});
