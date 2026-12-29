import { expect, it, vi } from "vitest";
import { getHowl } from "../../src/ts/audio/howler";

const { howlMock } = vi.hoisted(() => ({ howlMock: vi.fn() }));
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
