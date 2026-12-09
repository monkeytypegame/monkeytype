import { render, screen } from "@solidjs/testing-library";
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

  it("shows nothing in a matchmaking room, the match over or not", () => {
    enterRoom([makeUser("a"), makeUser("b")], {
      type: "mm",
      tribeMode: firstTo3,
    });
    TribeState.startMatch(["a", "b"]);
    startRace();
    render(() => <TribeResultBottom />);
    expectBottomShown(false);

    finishRace({ wins: { a: 3, b: 0 }, matchOver: true });

    expectBottomShown(false);
  });
});
