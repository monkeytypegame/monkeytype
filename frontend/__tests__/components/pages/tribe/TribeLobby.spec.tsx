// static json (layouts...) read from disk, the test state module loads some
import "../../../__harness__/mock-static";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../src/ts/states/router", () => ({
  getRoutePage: () => "tribe",
  getVisiblePage: () => "tribe",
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

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("../../../../src/ts/router/navigate", () => ({ navigate }));
const [getUserId, setUserId] = createSignal<string | null>("admin");
vi.mock("../../../../src/ts/auth/state", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getUserId: () => getUserId(),
}));

vi.mock("../../../../src/ts/integrations/ads", () => ({
  reinstateAds: vi.fn(),
}));

// links need a router
vi.mock("@tanstack/solid-router", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createLink: (component: unknown) => component,
}));

import type { Room } from "../../../../src/ts/tribe/types";

import { TribeLobby } from "../../../../src/ts/components/pages/tribe/TribeLobby";
import { getDefaultConfig } from "../../../../src/ts/constants/default-config";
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
      container.querySelector('[data-ui-element="tribeRaceHeader"]'),
    ).not.toBeNull();
    expect(screen.queryByText("Queue again")).toBeNull();
    expect(
      container.querySelector('[data-ui-element="tribeRaceHeader"]')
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

describe("TribeLobby watching a room as an admin", () => {
  afterEach(() => {
    TribeState.setRoom(undefined);
  });

  const watch = (type: "custom" | "mm"): HTMLElement => {
    enterRoom([makeUser("b", { isLeader: true }), makeUser("c")], {
      type,
      state: "LOBBY",
      config: getDefaultConfig() as unknown as Room["config"],
    });
    TribeState.setRoom(TribeState.getRoom(), { isWatching: true });
    return render(() => <TribeLobby />).container;
  };

  it.each(["custom", "mm"] as const)(
    "shows a %s room without anything that acts on it",
    (type) => {
      const container = watch(type);
      expect(container.textContent).toContain("watching");
      expect(container.textContent).toContain("2 players");
      expect(screen.getByText("Stop watching")).toBeInTheDocument();
      for (const text of ["Ready", "Start test", "Leave room", "Queue again"]) {
        expect(screen.queryByText(text)).toBeNull();
      }
      // writes as "Admin"
      expect(screen.queryByPlaceholderText(/as Admin/) !== null).toBe(
        type === "custom",
      );
      expect(screen.queryByRole("log") !== null).toBe(type === "custom");
    },
  );

  it("leaves the page when the admin signs out", () => {
    setUserId("admin");
    watch("custom");
    expect(navigate).not.toHaveBeenCalled();
    setUserId(null);
    expect(navigate).toHaveBeenCalledWith({ to: "/login" });
  });

  it("isn't watching anymore in the next room", () => {
    watch("custom");
    enterRoom([makeUser("a")], { config: TribeState.getRoom()?.config });
    expect(TribeState.isWatchingRoom()).toBe(false);
  });
});
