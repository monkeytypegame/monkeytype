import { beforeEach, describe, expect, it, vi } from "vitest";
import { setConfigStore } from "../../src/ts/config/store";
import * as TribeState from "../../src/ts/states/tribe";
import * as TribeSound from "../../src/ts/tribe/tribe-sound";
import type * as TribeTypes from "../../src/ts/tribe/types";

const { volume, play, local } = vi.hoisted(() => ({
  volume: vi.fn(),
  play: vi.fn(),
  local: { testActive: false, playing: "" },
}));
vi.mock("../../src/ts/test/engine/state", () => ({
  isTestActive: () => local.testActive,
}));
vi.mock("howler", () => ({
  Howler: { volume },
  Howl: class {
    name: string;
    constructor({ src }: { src: string }) {
      this.name = src.replace(/^.*\/|\.wav$/g, "");
    }
    seek(): void {
      //
    }
    play(): void {
      play(this.name);
    }
    playing(): boolean {
      return local.playing === this.name;
    }
  },
}));

// Howler starts at full volume, and nothing else sets it while the click and
// error sounds are off and the setting isn't changed
it("plays at the player's volume, with the other sounds off", async () => {
  setConfigStore("playSoundOnClick", "off");
  setConfigStore("playSoundOnError", "off");
  setConfigStore("soundVolume", 0.2);
  await import("../../src/ts/audio");

  TribeSound.load();
  await vi.waitFor(() => {
    TribeSound.play("start");
    expect(play).toHaveBeenCalled();
  });
  expect(volume.mock.calls).toEqual([[0.2]]);

  setConfigStore("soundVolume", 0.7);
  await vi.waitFor(() => expect(volume).toHaveBeenLastCalledWith(0.7));
});

const ME = "me";

function enterRoom(
  state: TribeTypes.RoomState,
  options: { type?: "custom" | "mm"; self?: Partial<TribeTypes.User> } = {},
): void {
  TribeState.setSocketId(ME);
  TribeState.setRoom({
    id: "room",
    type: options.type ?? "custom",
    state,
    users: { [ME]: { id: ME, name: "me", ...options.self } },
    size: 1,
  } as unknown as TribeTypes.Room);
}

/** Which of these are heard. */
function heard(...names: TribeSound.TribeSoundName[]): string[] {
  return names.filter((name) => {
    play.mockClear();
    TribeSound.play(name);
    return play.mock.calls.length > 0;
  });
}

describe("what's heard when", () => {
  const room = ["join", "leave", "chat", "quick_chat", "chat_mention"] as const;

  beforeEach(() => {
    local.testActive = false;
    local.playing = "";
    setConfigStore("tribeSounds", true);
  });

  it("all of it in the lobby", () => {
    enterRoom("LOBBY");
    expect(heard(...room)).toEqual(room);
  });

  it("none with the setting off", () => {
    enterRoom("LOBBY");
    setConfigStore("tribeSounds", false);
    expect(heard(...room, "start", "match_win")).toEqual([]);
  });

  it("just quick chats and the countdown before the race", () => {
    enterRoom("RACE_COUNTDOWN", {
      self: { isTyping: true, isFinished: false },
    });
    expect(heard(...room, "timer_tick", "cd")).toEqual([
      "quick_chat",
      "timer_tick",
      "cd",
    ]);
  });

  it("nothing of the room while racing, but the finish timer", () => {
    enterRoom("RACE_ONGOING", { self: { isTyping: true, isFinished: false } });
    local.testActive = true;
    expect(heard(...room, "ready", "timer_tick", "finish_timer")).toEqual([
      "finish_timer",
    ]);
  });

  it("the room again once finished, while others race", () => {
    enterRoom("RACE_ONE_FINISHED", {
      self: { isTyping: true, isFinished: true },
    });
    expect(heard(...room, "timer_tick")).toEqual([...room, "timer_tick"]);
  });

  it("the room and the countdown for spectators", () => {
    enterRoom("RACE_COUNTDOWN", { self: { isSpectating: true } });
    expect(heard(...room, "cd", "cd_go")).toEqual([...room, "cd", "cd_go"]);
  });

  it("joins and leaves while practicing in matchmaking", () => {
    enterRoom("RACE_COUNTDOWN", {
      type: "mm",
      self: { isTyping: true, isFinished: false },
    });
    expect(heard(...room)).toEqual(room);
    local.testActive = true;
    expect(heard(...room, "timer_tick")).toEqual([
      "join",
      "leave",
      "timer_tick",
    ]);
  });

  it("no leaving over the match win", () => {
    enterRoom("LOBBY");
    local.playing = "match_win";
    expect(heard("leave", "join")).toEqual(["join"]);
  });

  it("system messages, unless their event has a sound", () => {
    vi.useFakeTimers();
    try {
      // the fake clock starts at 0, before the sounds of the tests above
      vi.advanceTimersByTime(600_000);
      enterRoom("LOBBY");
      const heardWith = (event: () => void): unknown[] => {
        play.mockClear();
        event();
        vi.advanceTimersByTime(1000);
        return play.mock.calls.flat();
      };
      expect(heardWith(() => TribeSound.playSystemChat())).toEqual(["chat"]);
      // before or after its event
      expect(
        heardWith(() => {
          TribeSound.play("join");
          TribeSound.playSystemChat();
        }),
      ).toEqual(["join"]);
      expect(
        heardWith(() => {
          TribeSound.playSystemChat();
          TribeSound.play("finish");
        }),
      ).toEqual(["finish"]);
      expect(
        heardWith(() => {
          TribeSound.play("timer_tick");
          TribeSound.playSystemChat();
        }),
      ).toEqual(["timer_tick", "chat"]);
      // racing: silent, as the chat
      enterRoom("RACE_ONGOING", {
        self: { isTyping: true, isFinished: false },
      });
      expect(heardWith(() => TribeSound.playSystemChat())).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("connecting, unless the browser would hold it back", async () => {
    const activation = { hasBeenActive: true };
    vi.stubGlobal("navigator", { userActivation: activation });
    try {
      play.mockClear();
      await TribeSound.playConnected();
      expect(play.mock.calls).toEqual([["connected"]]);
      activation.hasBeenActive = false;
      await TribeSound.playConnected();
      expect(play).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("one of many finishing at once", () => {
    enterRoom("RACE_ONE_FINISHED");
    expect(heard("player_finish", "player_finish")).toEqual(["player_finish"]);
  });
});
