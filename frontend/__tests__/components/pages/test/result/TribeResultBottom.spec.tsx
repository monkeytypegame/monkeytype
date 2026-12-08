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
vi.mock("../../../../../src/ts/components/pages/tribe/TribeUserList", () => ({
  TribeUserList: () => <div data-testid="userList" />,
}));
vi.mock("../../../../../src/ts/components/pages/tribe/TribeInviteLink", () => ({
  TribeInviteLink: () => <div data-testid="inviteLink" />,
}));
vi.mock("../../../../../src/ts/states/router", () => ({
  getRoutePage: () => "test",
}));

import { TribeResultBottom } from "../../../../../src/ts/components/pages/test/result/TribeResultBottom";
import * as TribeState from "../../../../../src/ts/states/tribe";
import {
  enterRoom,
  firstTo3,
  makeUser,
  startRace,
} from "../../../../__harness__/tribe-room";

const noCrowns = { wpm: [], acc: [], raw: [], consistency: [] };

function countdown(container: HTMLElement): HTMLElement | null {
  return container.querySelector('[data-ui-element="tribeNextRaceCountdown"]');
}

function expectBottomShown(shown: boolean): void {
  for (const id of ["chat", "roomButtons", "userList", "inviteLink"]) {
    if (shown) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    } else {
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    }
  }
}

describe("TribeResultBottom", () => {
  beforeEach(() => {
    TribeState.setNextRaceCountdown(undefined);
    enterRoom([makeUser("a", { isLeader: true }), makeUser("b")], {
      tribeMode: firstTo3,
    });
  });

  it("shows chat, buttons, users and invite link outside a match", () => {
    const { container } = render(() => <TribeResultBottom />);

    expectBottomShown(true);
    expect(countdown(container)).toBeNull();
  });

  it("shows only the next race countdown during a match", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    TribeState.setFinalPositions({}, noCrowns, { a: 1, b: 0 }, false);
    const { container } = render(() => <TribeResultBottom />);

    expectBottomShown(false);
    expect(countdown(container)).toHaveClass("opacity-0");

    TribeState.setNextRaceCountdown("7");
    expect(countdown(container)).toHaveTextContent("Next race in: 7s");
    expect(countdown(container)).not.toHaveClass("opacity-0");
  });

  it("is back to normal after the deciding race", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    const { container } = render(() => <TribeResultBottom />);
    expectBottomShown(false);

    TribeState.setFinalPositions({}, noCrowns, { a: 3, b: 0 }, true);

    expectBottomShown(true);
    expect(countdown(container)).toBeNull();
  });
});
