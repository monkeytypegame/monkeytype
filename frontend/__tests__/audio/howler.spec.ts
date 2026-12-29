import { expect, it, vi } from "vitest";
import { clearTestSounds, getHowl } from "../../src/ts/audio/howler";

const { howlMock } = vi.hoisted(() => ({
  howlMock: vi.fn(function (this: { stop: () => void }) {
    this.stop = vi.fn();
  }),
}));
vi.mock("howler", () => ({
  Howler: { volume: vi.fn() },
  Howl: howlMock,
}));
vi.mock("virtual:sounds-hash", () => ({ soundsHash: "3fa9c1d2" }));

it("loads a sound at its versioned address, once", async () => {
  await getHowl("/sound/a.wav");
  await getHowl("/sound/a.wav");
  expect(howlMock.mock.calls).toEqual([[{ src: "/sound/a.wav?v=3fa9c1d2" }]]);
});

it("stops the test's sounds, not tribe's", async () => {
  const click = await getHowl("../sounds/click1/1.wav");
  const leave = await getHowl("/sound/tribe-sounds/leave.wav");
  await clearTestSounds();
  expect(click.stop).toHaveBeenCalledOnce();
  expect(leave.stop).not.toHaveBeenCalled();
});
