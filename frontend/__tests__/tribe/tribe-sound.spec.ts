import { expect, it, vi } from "vitest";
import { setConfigStore } from "../../src/ts/config/store";
import * as TribeSound from "../../src/ts/tribe/tribe-sound";

const { volume, play } = vi.hoisted(() => ({ volume: vi.fn(), play: vi.fn() }));
vi.mock("howler", () => ({
  Howler: { volume },
  Howl: class {
    seek(): void {
      //
    }
    play(): void {
      play();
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
