import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const local = vi.hoisted(() => ({ page: "test", popup: false }));
const quickChat = vi.hoisted(() => vi.fn());
const playSound = vi.hoisted(() => vi.fn());

vi.mock("../../src/ts/tribe/tribe-socket", () => ({
  default: { out: { room: { quickChat } } },
}));
vi.mock("../../src/ts/tribe/tribe-sound", () => ({ play: playSound }));
vi.mock("../../src/ts/states/router", () => ({
  getRoutePage: () => local.page,
}));
vi.mock("../../src/ts/utils/misc", () => ({
  isAnyPopupVisible: () => local.popup,
}));

import * as TribeState from "../../src/ts/states/tribe";
import {
  clearQuickChats,
  getQuickChatSet,
  getUserQuickChats,
  onQuickChatKeydown,
  showQuickChat,
} from "../../src/ts/tribe/quick-chat";
import type * as TribeTypes from "../../src/ts/tribe/types";

const ME = "me";
const OTHER = "other";

function enterRoom(
  state: TribeTypes.RoomState,
  options: { match?: boolean; spectating?: boolean } = {},
): void {
  TribeState.setSocketId(ME);
  TribeState.setRoom({
    id: "room",
    state: "LOBBY",
    users: {
      [ME]: {
        id: ME,
        key: "0",
        name: "me",
        isLeader: true,
        isSpectating: options.spectating,
      },
      [OTHER]: { id: OTHER, key: "1", name: "other", isReady: true },
    },
    size: 2,
    isPrivate: true,
    name: "room",
    config: {} as TribeTypes.RoomConfig,
    tribeMode: { mode: "single" } as TribeTypes.TribeMode,
    maxRaw: 0,
    maxWpm: 0,
    minRaw: 0,
    minWpm: 0,
    seed: 0,
  });
  if (options.match === true) TribeState.startMatch([ME, OTHER]);
  TribeState.setRoomState("RACE_COUNTDOWN");
  TribeState.resetUsersForRace();
  TribeState.setRoomState(state);
}

function press(code: string, target?: HTMLElement): void {
  const event = new KeyboardEvent("keydown", { code, bubbles: true });
  (target ?? document.body).dispatchEvent(event);
}

describe("quick chats", () => {
  // one fake clock for all tests: the send cooldown's clock never goes back
  beforeAll(() => {
    vi.useFakeTimers();
  });
  afterAll(() => {
    vi.useRealTimers();
  });
  beforeEach(() => {
    quickChat.mockClear();
    playSound.mockClear();
    Object.assign(local, { page: "test", popup: false });
    document.addEventListener("keydown", onQuickChatKeydown);
  });
  afterEach(() => {
    document.removeEventListener("keydown", onQuickChatKeydown);
    // the next test starts clear of the send cooldown
    vi.advanceTimersByTime(1000);
    clearQuickChats();
    TribeState.setRoom(undefined);
    document.body.innerHTML = "";
  });

  describe("the set a player can send", () => {
    it("countdown while waiting to race", () => {
      enterRoom("RACE_COUNTDOWN");
      expect(getQuickChatSet()).toBe("countdown");
    });

    it("none while racing, finished once done", () => {
      enterRoom("RACE_ONGOING");
      expect(getQuickChatSet()).toBeUndefined();
      TribeState.setUserResult(ME, undefined);
      expect(getQuickChatSet()).toBe("finished");
    });

    it("race mid-match, match once it's over or for a single race", () => {
      enterRoom("SHOWING_RESULTS", { match: true });
      expect(getQuickChatSet()).toBe("race");
      TribeState.endMatch([ME]);
      expect(getQuickChatSet()).toBe("match");

      enterRoom("SHOWING_RESULTS");
      expect(getQuickChatSet()).toBe("match");
    });

    it("none for spectators, in the lobby or off the test page", () => {
      enterRoom("RACE_COUNTDOWN", { spectating: true });
      expect(getQuickChatSet()).toBeUndefined();

      enterRoom("RACE_ONGOING", { spectating: true });
      expect(getQuickChatSet()).toBeUndefined();

      enterRoom("LOBBY");
      expect(getQuickChatSet()).toBeUndefined();

      enterRoom("SHOWING_RESULTS");
      local.page = "tribe";
      expect(getQuickChatSet()).toBeUndefined();
    });
  });

  describe("keys", () => {
    it("1-4 send the set's chat, at most once per 300ms", () => {
      enterRoom("SHOWING_RESULTS");
      press("Digit1");
      press("Digit2");
      expect(quickChat).toHaveBeenCalledTimes(1);
      expect(quickChat).toHaveBeenLastCalledWith({ set: "match", index: 0 });

      vi.advanceTimersByTime(299);
      press("Digit3");
      expect(quickChat).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(1);
      press("Numpad4");
      expect(quickChat).toHaveBeenLastCalledWith({ set: "match", index: 3 });
      expect(quickChat).toHaveBeenCalledTimes(2);
    });

    it("send from the words input, not from other inputs or popups", () => {
      enterRoom("RACE_COUNTDOWN");
      const chatInput = document.createElement("input");
      const wordsInput = document.createElement("textarea");
      wordsInput.id = "wordsInput";
      document.body.append(chatInput, wordsInput);

      press("Digit1", chatInput);
      expect(quickChat).not.toHaveBeenCalled();

      local.popup = true;
      press("Digit1");
      expect(quickChat).not.toHaveBeenCalled();
      local.popup = false;

      press("Digit3", wordsInput);
      expect(quickChat).toHaveBeenLastCalledWith({
        set: "countdown",
        index: 2,
      });
    });

    it("ignore other keys and modified ones", () => {
      enterRoom("SHOWING_RESULTS");
      press("Digit5");
      for (const modifier of ["ctrlKey", "shiftKey", "altKey", "metaKey"]) {
        document.body.dispatchEvent(
          new KeyboardEvent("keydown", {
            code: "Digit1",
            [modifier]: true,
            bubbles: true,
          }),
        );
      }
      expect(quickChat).not.toHaveBeenCalled();
    });
  });

  describe("floating chats", () => {
    it("float above the sender's name for a second", () => {
      enterRoom("SHOWING_RESULTS");
      showQuickChat({ userId: OTHER, set: "match", index: 1 });
      showQuickChat({ userId: OTHER, set: "match", index: 0 });
      expect(getUserQuickChats(OTHER).map((c) => c.text)).toEqual([
        "gg wp",
        "gg",
      ]);
      expect(getUserQuickChats(ME)).toEqual([]);

      vi.advanceTimersByTime(1000);
      expect(getUserQuickChats(OTHER)).toEqual([]);
    });

    it("play their sound, own ones too", () => {
      enterRoom("SHOWING_RESULTS");
      showQuickChat({ userId: ME, set: "match", index: 0 });
      expect(playSound).toHaveBeenLastCalledWith("quick_chat");
      showQuickChat({ userId: OTHER, set: "match", index: 0 });
      expect(playSound).toHaveBeenCalledTimes(2);
    });

    it("the finished set never shows to a player still racing", () => {
      enterRoom("RACE_ONGOING");
      showQuickChat({ userId: OTHER, set: "finished", index: 0 });
      expect(getUserQuickChats(OTHER)).toEqual([]);

      TribeState.setUserResult(ME, undefined);
      showQuickChat({ userId: OTHER, set: "finished", index: 0 });
      expect(getUserQuickChats(OTHER).map((c) => c.text)).toEqual(["wow!"]);
    });
  });
});
