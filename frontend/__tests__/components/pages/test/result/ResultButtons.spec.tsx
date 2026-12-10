// static json (layouts...) read from disk, the test state module loads some
import "../../../../__harness__/mock-static";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { restartMock } = vi.hoisted(() => ({ restartMock: vi.fn() }));
vi.mock("../../../../../src/ts/test/test-logic", () => ({
  restartTest: restartMock,
  repeatTest: vi.fn(),
}));
vi.mock("../../../../../src/ts/states/router", () => ({
  getRoutePage: () => "test",
}));
const { joinMatchmaking, leaveRoom } = vi.hoisted(() => ({
  joinMatchmaking: vi.fn(),
  leaveRoom: vi.fn(),
}));
vi.mock("../../../../../src/ts/tribe/tribe", () => ({
  initRace: vi.fn(),
  readyUp: vi.fn(),
  joinMatchmaking,
  leaveRoom,
}));

import { ResultButtons } from "../../../../../src/ts/components/pages/test/result/ResultButtons";
import { setConfigStore } from "../../../../../src/ts/config/store";
import { __testing as configTesting } from "../../../../../src/ts/config/testing";
import "../../../../../src/ts/input/hotkeys";
import * as TribeState from "../../../../../src/ts/states/tribe";
import * as CustomText from "../../../../../src/ts/test/engine/custom-text";
import { setWordsInfo } from "../../../../../src/ts/test/engine/state";
import { takeTestSettings } from "../../../../../src/ts/test/engine/test-settings";
import {
  enterRoom,
  finishRace,
  firstTo3,
  makeUser,
  startRace,
} from "../../../../__harness__/tribe-room";

/** The current test's length: a long one can't be quick restarted. */
function setLongTest(long: boolean): void {
  configTesting.replaceConfig({
    ...configTesting.getConfig(),
    mode: "words",
    words: long ? 1000 : 50,
  });
  takeTestSettings(CustomText.getData());
}

function setWordsHave(has: { tab?: boolean; newline?: boolean }): void {
  setWordsInfo({
    hasTab: has.tab ?? false,
    hasNewline: has.newline ?? false,
    hasNumbers: false,
    hasKorean: false,
  });
}

describe("ResultButtons", () => {
  describe("tab with quick restart off", () => {
    beforeEach(() => {
      setConfigStore("quickRestart", "off");
      restartMock.mockClear();
    });

    afterEach(() => {
      setLongTest(false);
      setWordsHave({});
    });

    it.each([
      { name: "short test", setup: () => undefined },
      { name: "long test", setup: () => setLongTest(true) },
      { name: "words have tab", setup: () => setWordsHave({ tab: true }) },
      {
        name: "words have newline",
        setup: () => setWordsHave({ newline: true }),
      },
    ])("focuses the next test button ($name)", async ({ setup }) => {
      setup();
      const { container } = render(() => <ResultButtons glarses={false} />);

      await userEvent.tab();

      expect(document.activeElement).toBe(
        container.querySelector('[data-ui-element="restartTestButton"]'),
      );
      expect(restartMock).not.toHaveBeenCalled();
    });
  });

  describe("tab with quick restart on tab", () => {
    beforeEach(() => {
      setConfigStore("quickRestart", "tab");
      restartMock.mockClear();
    });

    it("restarts the test", async () => {
      render(() => <ResultButtons glarses={false} />);

      await userEvent.tab();

      expect(restartMock).toHaveBeenCalledWith({ isQuickRestart: true });
    });
  });

  describe("matchmaking room", () => {
    beforeEach(() => {
      enterRoom([makeUser("a"), makeUser("b")], {
        type: "mm",
        queue: 2,
        tribeMode: firstTo3,
      });
      TribeState.startMatch(["a", "b"]);
      startRace();
    });

    afterEach(() => {
      TribeState.setRoom(undefined);
    });

    it("has no ready, queue again or leave between races", () => {
      finishRace({ wins: { a: 1, b: 0 } });
      const { container } = render(() => <ResultButtons glarses={false} />);

      expect(container.querySelector("#readyButton")).toBeNull();
      expect(screen.queryByLabelText("Queue again")).toBeNull();
      expect(screen.queryByLabelText("Leave room")).toBeNull();
    });

    it("queues again or leaves once the match is over", () => {
      finishRace({ wins: { a: 3, b: 0 }, matchOver: true });
      render(() => <ResultButtons glarses={false} />);

      fireEvent.click(screen.getByLabelText("Queue again"));
      expect(joinMatchmaking).toHaveBeenCalledWith(2);
      fireEvent.click(screen.getByLabelText("Leave room"));
      expect(leaveRoom).toHaveBeenCalled();
    });
  });

  describe("matchmaking practice", () => {
    beforeEach(() => {
      enterRoom([makeUser("a")], {
        type: "mm",
        queue: 1,
        state: "RACE_COUNTDOWN",
      });
      // the test page swapped a practice in
      TribeState.setPracticeShown(true);
    });

    afterEach(() => {
      TribeState.setRoom(undefined);
    });

    it("is a practice until the room locks, then the race", () => {
      expect(TribeState.isMatchmakingPractice()).toBe(true);
      expect(TribeState.isTribeTest()).toBe(false);

      TribeState.setMatchmakingLocked(true);
      expect(TribeState.isMatchmakingPractice()).toBe(false);
      expect(TribeState.isTribeTest()).toBe(true);
    });

    it("starts the next practice or leaves", () => {
      render(() => <ResultButtons glarses={false} />);

      expect(screen.queryByLabelText("Queue again")).toBeNull();
      fireEvent.click(screen.getByLabelText("Next test"));
      expect(restartMock).toHaveBeenCalledWith();
      fireEvent.click(screen.getByLabelText("Leave room"));
      expect(leaveRoom).toHaveBeenCalled();
    });
  });
});
