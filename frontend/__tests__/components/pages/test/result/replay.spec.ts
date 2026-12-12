import { afterEach, expect, it, vi } from "vitest";
import type { EventLog } from "@monkeytype/schemas/event-log";

import {
  jumpToLetter,
  replayState,
  resetReplay,
  togglePlayback,
  toggleReplayDisplay,
} from "../../../../../src/ts/components/pages/test/result/replay";

const { getResultData } = vi.hoisted(() => ({ getResultData: vi.fn() }));

vi.mock("../../../../../src/ts/test/engine/state", () => ({ getResultData }));
vi.mock("../../../../../src/ts/audio", () => ({
  playClick: vi.fn(),
  playError: vi.fn(),
}));
vi.mock("../../../../../src/ts/config/store", () => ({ getConfig: {} }));

afterEach(() => {
  resetReplay();
  vi.useRealTimers();
  getResultData.mockReset();
});

it("keeps the last recorded state when seeking past the replay and can restart", () => {
  vi.useFakeTimers();
  const eventLog: EventLog = {
    version: 1,
    context: {
      mode: "time",
      mode2: "15",
      targetWords: ["cat"],
      bailedOut: false,
      hasKorean: false,
    },
    events: [
      {
        type: "input",
        testMs: 0,
        data: {
          inputType: "insertText",
          wordIndex: 0,
          charIndex: 0,
          inputValue: "c",
          data: "c",
          correct: true,
        },
      },
      {
        type: "input",
        testMs: 1200,
        data: {
          inputType: "insertText",
          wordIndex: 0,
          charIndex: 1,
          inputValue: "ca",
          data: "a",
          correct: true,
        },
      },
    ],
  };
  getResultData.mockReturnValue({ eventLog });
  toggleReplayDisplay();
  togglePlayback();
  vi.runAllTimers();

  jumpToLetter(0, 2);
  expect(replayState.words[0]?.letters.map((letter) => letter.state)).toEqual([
    "correct",
    "correct",
    "",
  ]);
  expect(replayState.stats).toBe("0wpm\t1s");

  togglePlayback();
  expect(replayState.playState).toBe("playing");
  vi.advanceTimersByTime(0);
  expect(replayState.words[0]?.letters.map((letter) => letter.state)).toEqual([
    "correct",
    "",
    "",
  ]);
  vi.runAllTimers();
  expect(replayState.playState).toBe("start");
});
