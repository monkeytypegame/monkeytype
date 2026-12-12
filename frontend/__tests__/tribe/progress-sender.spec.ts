import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const local = vi.hoisted(() => ({
  wordIndex: 0,
  input: "",
  ms: 0,
  mistakes: 0,
}));
const raceTick = vi.hoisted(() => vi.fn());

vi.mock("../../src/ts/tribe/tribe-socket", () => ({
  default: { out: { room: { raceTick } } },
}));
vi.mock("../../src/ts/states/tribe", () => ({ isRaceActive: () => true }));
vi.mock("../../src/ts/test/engine/state", () => ({
  getActiveWordIndex: () => local.wordIndex,
  isTestActive: () => true,
}));
vi.mock("../../src/ts/test/engine/events/data", () => ({
  getCurrentInput: () => local.input,
}));
vi.mock("../../src/ts/test/engine/events/live-cache", () => ({
  getLiveCachedIncorrectInputs: () => local.mistakes,
}));
vi.mock("../../src/ts/tribe/tribe-positions", () => ({
  getRaceTime: () => local.ms,
}));

import {
  sendFinalPosition,
  startSending,
  stopSending,
} from "../../src/ts/tribe/progress-sender";

const timing = {
  startedAt: 0,
  updateRate: 50,
  statsRate: 500,
};
const stats = { wpm: 80, raw: 82, acc: 99, progress: 10, afk: false };

describe("progress sender race ticks", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    raceTick.mockClear();
    Object.assign(local, { wordIndex: 0, input: "", ms: 0, mistakes: 0 });
  });
  afterEach(() => {
    stopSending();
    vi.useRealTimers();
  });

  it("sends the position when it moved, nothing when nothing changed", () => {
    startSending(timing, () => stats);
    local.input = "h";
    local.ms = 40;
    vi.advanceTimersByTime(50);

    expect(raceTick).toHaveBeenLastCalledWith({ p: [0, 1, 40] });

    vi.advanceTimersByTime(100);

    expect(raceTick).toHaveBeenCalledTimes(1);
  });

  it("sends fresh stats once, on the tick after they're computed", () => {
    startSending(timing, () => stats);
    // computed at 500, after that tick: out with the one at 550
    vi.advanceTimersByTime(550);

    expect(raceTick).toHaveBeenLastCalledWith({ s: stats });

    local.input = "he";
    local.ms = 570;
    vi.advanceTimersByTime(50);

    expect(raceTick).toHaveBeenLastCalledWith({ p: [0, 2, 570] });
    // the starting position, the stats, the move
    expect(raceTick).toHaveBeenCalledTimes(3);
  });

  it("flags a mistake made since the last tick, once", () => {
    startSending(timing, () => stats);
    local.input = "x";
    local.ms = 40;
    local.mistakes = 1;
    vi.advanceTimersByTime(50);

    expect(raceTick).toHaveBeenLastCalledWith({ p: [0, 1, 40], e: true });

    vi.advanceTimersByTime(50);

    expect(raceTick).toHaveBeenCalledTimes(1);
  });

  it("sends a mistake alone when the position didn't move", () => {
    startSending(timing, () => stats);
    // the start position goes out first
    vi.advanceTimersByTime(50);
    local.mistakes = 2;
    vi.advanceTimersByTime(50);

    expect(raceTick).toHaveBeenLastCalledWith({ e: true });
  });

  it("sends the final position at once", () => {
    startSending(timing, () => stats);
    local.wordIndex = 3;
    local.ms = 15_000;
    sendFinalPosition();

    expect(raceTick).toHaveBeenLastCalledWith({ p: [3, 0, 15_000] });
  });
});
