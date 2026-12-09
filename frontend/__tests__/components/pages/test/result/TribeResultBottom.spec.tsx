import { fireEvent, render, screen } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../../src/ts/components/pages/tribe/TribeChat", () => ({
  TribeChat: () => <div data-testid="chat" />,
}));
vi.mock(
  "../../../../../src/ts/components/pages/tribe/TribeRoomButtons",
  () => ({
    TribeRoomButtons: () => <div data-testid="roomButtons" />,
  }),
);
vi.mock("../../../../../src/ts/components/pages/tribe/TribeUserPills", () => ({
  TribeUserPills: () => <div data-testid="userPills" />,
}));
vi.mock("../../../../../src/ts/components/pages/tribe/TribeInviteLink", () => ({
  TribeInviteLink: () => <div data-testid="inviteLink" />,
}));
vi.mock("../../../../../src/ts/states/router", () => ({
  getRoutePage: () => "test",
}));
const { joinMatchmaking, leaveRoom } = vi.hoisted(() => ({
  joinMatchmaking: vi.fn(),
  leaveRoom: vi.fn(),
}));
vi.mock("../../../../../src/ts/tribe/tribe", () => ({
  joinMatchmaking,
  leaveRoom,
}));

import type { Room } from "../../../../../src/ts/tribe/types";

import { TribeResultBottom } from "../../../../../src/ts/components/pages/test/result/TribeResultBottom";
import * as TribeState from "../../../../../src/ts/states/tribe";
import {
  enterRoom,
  finishRace,
  firstTo3,
  makeUser,
  startRace,
} from "../../../../__harness__/tribe-room";

function expectBottomShown(shown: boolean): void {
  for (const id of ["chat", "roomButtons", "userPills", "inviteLink"]) {
    if (shown) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    } else {
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    }
  }
}

describe("TribeResultBottom", () => {
  beforeEach(() => {
    enterRoom([makeUser("a", { isLeader: true }), makeUser("b")], {
      tribeMode: firstTo3,
    });
  });

  it("shows chat, buttons, users and invite link outside a match", () => {
    render(() => <TribeResultBottom />);

    expectBottomShown(true);
  });

  it("is hidden during a match", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    finishRace({ wins: { a: 1, b: 0 } });
    render(() => <TribeResultBottom />);

    expectBottomShown(false);
  });

  it("keeps chat and users during an infinite match, without the buttons", () => {
    enterRoom([makeUser("a", { isLeader: true }), makeUser("b")], {
      tribeMode: firstTo3,
      config: { mode: "time", time: 0 } as Room["config"],
    });
    TribeState.startMatch(["a", "b"]);
    startRace();
    render(() => <TribeResultBottom />);

    expect(screen.getByTestId("chat")).toBeInTheDocument();
    expect(screen.getByTestId("userPills")).toBeInTheDocument();
    expect(screen.queryByTestId("roomButtons")).not.toBeInTheDocument();
  });

  it("is back to normal after the deciding race", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    render(() => <TribeResultBottom />);
    expectBottomShown(false);

    finishRace({ wins: { a: 3, b: 0 }, matchOver: true });

    expectBottomShown(true);
  });

  describe("matchmaking room", () => {
    beforeEach(() => {
      joinMatchmaking.mockClear();
      leaveRoom.mockClear();
      enterRoom([makeUser("a"), makeUser("b")], {
        type: "mm",
        queue: 2,
        tribeMode: firstTo3,
      });
      TribeState.startMatch(["a", "b"]);
      startRace();
    });

    it("shows nothing between races", () => {
      finishRace({ wins: { a: 1, b: 0 } });
      render(() => <TribeResultBottom />);

      expectBottomShown(false);
      expect(screen.queryByText("Queue again")).not.toBeInTheDocument();
    });

    it("offers queue again and leave once the match is over, no chat", () => {
      finishRace({ wins: { a: 3, b: 0 }, matchOver: true });
      render(() => <TribeResultBottom />);

      expectBottomShown(false);
      fireEvent.click(screen.getByText("Queue again"));
      expect(joinMatchmaking).toHaveBeenCalledWith(2);
      fireEvent.click(screen.getByText("Leave"));
      expect(leaveRoom).toHaveBeenCalled();
    });
  });
});
