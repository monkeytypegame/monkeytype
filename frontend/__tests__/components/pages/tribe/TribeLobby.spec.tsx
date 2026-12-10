// static json (layouts...) read from disk, the test state module loads some
import "../../../__harness__/mock-static";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../src/ts/states/router", () => ({
  getRoutePage: () => "tribe",
}));
const { joinMatchmaking, leaveRoom } = vi.hoisted(() => ({
  joinMatchmaking: vi.fn(),
  leaveRoom: vi.fn(),
}));
vi.mock("../../../../src/ts/tribe/tribe", () => ({
  initRace: vi.fn(),
  readyUp: vi.fn(),
  joinMatchmaking,
  leaveRoom,
}));

import { TribeLobby } from "../../../../src/ts/components/pages/tribe/TribeLobby";
import * as TribeState from "../../../../src/ts/states/tribe";
import {
  enterRoom,
  finishRace,
  health1000,
  makeUser,
  startRace,
} from "../../../__harness__/tribe-room";

describe("TribeLobby in a matchmaking room", () => {
  beforeEach(() => {
    enterRoom([makeUser("a"), makeUser("b"), makeUser("c")], {
      type: "mm",
      queue: 2,
      tribeMode: health1000,
    });
    TribeState.startMatch(["a", "b", "c"]);
    startRace();
    // a is out, b and c race on
    finishRace({
      positions: { 1: [{ id: "b" }], 2: [{ id: "c" }], 3: [{ id: "a" }] },
      health: { a: 0, b: 1000, c: 500 },
      eliminated: ["a"],
    });
  });

  afterEach(() => {
    TribeState.setRoom(undefined);
    vi.clearAllMocks();
  });

  it("an eliminated member spectates the match", () => {
    expect(TribeState.isMatchmakingSpectating()).toBe(true);
  });

  it("shows the match and only a leave button while it's on", () => {
    const { container } = render(() => <TribeLobby />);

    expect(
      container.querySelector('[data-ui-element="tribeMatchmakingSpectate"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-ui-element="tribeResultHeader"]'),
    ).not.toBeNull();
    expect(screen.queryByText("Queue again")).toBeNull();
    expect(
      container.querySelector('[data-ui-element="tribeResultHeader"]')
        ?.textContent,
    ).toContain("Spectating race 1");
    // no lobby: chat, settings, invite link
    expect(container.textContent).not.toContain("room code");

    fireEvent.click(screen.getByText("Leave room"));
    expect(leaveRoom).toHaveBeenCalled();
  });

  it("queues again once the match is over", () => {
    TribeState.endMatch(["b"]);
    render(() => <TribeLobby />);

    expect(TribeState.isMatchmakingSpectating()).toBe(false);
    fireEvent.click(screen.getByText("Queue again"));
    expect(joinMatchmaking).toHaveBeenCalledWith(2);
  });
});
