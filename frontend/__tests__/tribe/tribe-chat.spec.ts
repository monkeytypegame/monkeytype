import { beforeEach, describe, expect, it, vi } from "vitest";

const { chattingUpdate, chatMessage, getEmojiList } = vi.hoisted(() => ({
  chattingUpdate: vi.fn(),
  chatMessage: vi.fn(),
  getEmojiList: vi.fn(),
}));

vi.mock("../../src/ts/tribe/tribe-socket", () => ({
  default: { out: { room: { chattingUpdate, chatMessage } } },
}));
vi.mock("../../src/ts/utils/json-data", () => ({ getEmojiList }));

import { clearChatMessages, getChatMessages } from "../../src/ts/states/tribe";
import {
  receiveMessage,
  resetChatting,
  sendMessage,
  setChatting,
} from "../../src/ts/tribe/tribe-chat";

describe("tribe chat", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetChatting();
    clearChatMessages();
    getEmojiList.mockResolvedValue([]);
  });

  describe("setChatting", () => {
    it("tells the server only on a change", () => {
      setChatting(true);
      setChatting(true);
      setChatting(false);
      setChatting(false);
      expect(chattingUpdate.mock.calls).toEqual([[true], [false]]);
    });

    it("starts over not chatting after a reset", () => {
      setChatting(true);
      resetChatting();
      setChatting(false);
      setChatting(true);
      expect(chattingUpdate.mock.calls).toEqual([[true], [true]]);
    });

    it("sending a message stops chatting", () => {
      setChatting(true);
      vi.spyOn(performance, "now").mockReturnValue(1e9);
      expect(sendMessage("hi")).toBe(true);
      expect(chattingUpdate.mock.calls).toEqual([[true], [false]]);
      expect(chatMessage).toHaveBeenCalledWith("hi");
    });
  });

  describe("receiveMessage", () => {
    it("adds the message", async () => {
      await receiveMessage(true, undefined, "hello");
      expect(getChatMessages().map((m) => m.html)).toEqual(["hello"]);
    });

    it("keeps a message whose emoji list failed to load", async () => {
      getEmojiList.mockRejectedValue(new Error("offline"));
      await receiveMessage(true, undefined, "hi &#58;smile&#58;");
      expect(getChatMessages().map((m) => m.html)).toEqual([
        "hi &#58;smile&#58;",
      ]);
    });

    it("drops a message still being built when the chat was cleared", async () => {
      const pending = receiveMessage(true, undefined, "old room");
      clearChatMessages();
      await pending;
      expect(getChatMessages()).toEqual([]);
    });
  });
});
