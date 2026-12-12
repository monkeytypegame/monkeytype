// static json (layouts...) read from disk, the test state module loads some
import "../../../__harness__/mock-static";
import { render } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it } from "vitest";

import { TribeBars } from "../../../../src/ts/components/pages/tribe/TribeBars";
import * as TribeState from "../../../../src/ts/states/tribe";
import {
  enterRoom,
  finishRace,
  firstTo3,
  health1000,
  makeUser,
  startRace,
} from "../../../__harness__/tribe-room";

/** Each bar's dots: true for filled. Undefined for a bar without dots. */
function rowDots(container: HTMLElement): (boolean[] | undefined)[] {
  return [...container.querySelectorAll("tr")].map((row) => {
    const dots = row.querySelector('[data-ui-element="tribeWinsDots"]');
    if (dots === null) return undefined;
    return [...dots.children].map((dot) => {
      if (dot.classList.contains("bg-current")) return true;
      expect(dot).toHaveClass("bg-sub-alt");
      return false;
    });
  });
}

describe("TribeBars wins dots", () => {
  beforeEach(() => {
    enterRoom([makeUser("a", { isLeader: true }), makeUser("b")], {
      tribeMode: firstTo3,
    });
  });

  it("aren't shown in single mode", () => {
    enterRoom([makeUser("a", { wins: 1 }), makeUser("b", { wins: 1 })]);
    startRace();
    const { container } = render(() => <TribeBars />);

    expect(rowDots(container)).toEqual([undefined, undefined]);
    expect(container.querySelectorAll("tr td")).toHaveLength(8);
  });

  it("show between the name and the bar during a match", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    finishRace({ wins: { a: 2, b: 1 } });
    const { container } = render(() => <TribeBars />);

    // own bar goes last
    expect(rowDots(container)).toEqual([
      [true, false, false],
      [true, true, false],
    ]);
    const cells = container.querySelectorAll("tr")[0]?.children;
    expect(cells?.[0]).toHaveTextContent("b");
    expect(
      cells?.[1]?.querySelector('[data-ui-element="tribeWinsDots"]'),
    ).not.toBeNull();
  });
});

/** Each bar's health bar: its fill width and tooltip. Undefined without one. */
function rowHealth(
  container: HTMLElement,
): ({ width: string; label: string | null; low: boolean } | undefined)[] {
  return [...container.querySelectorAll("tr")].map((row) => {
    const bar = row.querySelector<HTMLElement>(
      '[data-ui-element="tribeHealthBar"]',
    );
    if (bar === null) return undefined;
    const fill = bar.firstElementChild as HTMLElement;
    return {
      width: fill.style.width,
      label: bar.getAttribute("aria-label"),
      low: fill.classList.contains("bg-error"),
    };
  });
}

describe("TribeBars health bars", () => {
  beforeEach(() => {
    enterRoom(
      [makeUser("a", { isLeader: true }), makeUser("b"), makeUser("c")],
      { tribeMode: health1000 },
    );
  });

  it("aren't shown in first to", () => {
    enterRoom([makeUser("a"), makeUser("b")], { tribeMode: firstTo3 });
    TribeState.startMatch(["a", "b"]);
    startRace();
    const { container } = render(() => <TribeBars />);

    expect(rowHealth(container)).toEqual([undefined, undefined]);
  });

  it("show between the name and the bar during a match", () => {
    TribeState.startMatch(["a", "b", "c"]);
    startRace();
    finishRace({ health: { a: 200, b: 600, c: 1000 } });
    const { container } = render(() => <TribeBars />);

    // own bar goes last, error color below a quarter
    expect(rowHealth(container)).toEqual([
      { width: "60%", label: "600 / 1000", low: false },
      { width: "100%", label: "1000 / 1000", low: false },
      { width: "20%", label: "200 / 1000", low: true },
    ]);
    const cells = container.querySelectorAll("tr")[0]?.children;
    expect(cells?.[0]).toHaveTextContent("b");
    expect(
      cells?.[1]?.querySelector('[data-ui-element="tribeHealthBar"]'),
    ).not.toBeNull();
  });

  it("show the health the server gives matchmaking players on join, before the match", () => {
    enterRoom(
      [makeUser("a", { health: 1000 }), makeUser("b", { health: 1000 })],
      { tribeMode: health1000, type: "mm", state: "RACE_COUNTDOWN" },
    );
    startRace();
    const { container } = render(() => <TribeBars />);

    expect(rowHealth(container)).toEqual([
      { width: "100%", label: "1000 / 1000", low: false },
      { width: "100%", label: "1000 / 1000", low: false },
    ]);
  });

  it("eliminated members race no more, listed after the racers with an empty bar", () => {
    TribeState.startMatch(["a", "b", "c"]);
    startRace();
    finishRace({ health: { a: 0, b: 600, c: 1000 }, eliminated: ["a"] });
    startRace();
    expect(TribeState.getRaceParticipants().map((p) => p.id)).toEqual([
      "b",
      "c",
    ]);

    const bars = render(() => <TribeBars />);
    expect(rowHealth(bars.container)).toEqual([
      { width: "60%", label: "600 / 1000", low: false },
      { width: "100%", label: "1000 / 1000", low: false },
      { width: "0%", label: "0 / 1000", low: true },
    ]);
    // the name fades (not its cell: quick chats float there unfaded)
    const faded = [...bars.container.querySelectorAll("tr")].map(
      (row) => row.querySelector("td:first-child .opacity-25") !== null,
    );
    expect(faded).toEqual([false, false, true]);
  });

  it("eliminated members are listed the latest eliminated first", () => {
    TribeState.startMatch(["a", "b", "c"]);
    startRace();
    finishRace({ health: { a: 0, b: 600, c: 1000 }, eliminated: ["a"] });
    startRace();
    finishRace({ health: { b: 0, c: 1000 }, eliminated: ["b"] });
    expect(TribeState.getEliminatedMembers().map((m) => m.id)).toEqual([
      "b",
      "a",
    ]);
  });
});

describe("TribeBars avatars", () => {
  it("shows a signed-in player's discord avatar, a guest the icon", () => {
    enterRoom([
      makeUser("a", {
        discordId: "123456789012345678",
        discordAvatar: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      }),
      makeUser("b"),
    ]);
    startRace();
    const { container } = render(() => <TribeBars />);
    const images = [...container.querySelectorAll("img")];

    expect(images).toHaveLength(1);
    expect(images[0]?.getAttribute("src")).toContain(
      "avatars/123456789012345678/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png",
    );
  });
});
