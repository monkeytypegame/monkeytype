// static json (layouts...) read from disk, the test state module loads some
import "../../../../__harness__/mock-static";
import { render } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock(
  "../../../../../src/ts/components/pages/test/tribe/TribeMiniChart",
  () => ({
    TribeMiniChart: () => <div />,
  }),
);
vi.mock("../../../../../src/ts/tribe/tribe-chart-controller", () => ({
  updateChartMaxValues: vi.fn(),
}));

import type { Room, User } from "../../../../../src/ts/tribe/types";

import { TribeResultTop } from "../../../../../src/ts/components/pages/test/result/TribeResultTop";
import * as TribeState from "../../../../../src/ts/states/tribe";
import {
  enterRoom,
  finishRace,
  firstTo3,
  health1000,
  makeUser,
  startRace,
} from "../../../../__harness__/tribe-room";

/** Each row's dots: true for filled. Undefined for a row without dots. */
function rowDots(container: HTMLElement): (boolean[] | undefined)[] {
  return [...container.querySelectorAll("tbody tr")].map((row) => {
    const dots = row.querySelector('[data-ui-element="tribeWinsDots"]');
    if (dots === null) return undefined;
    return [...dots.children].map((dot) => {
      if (dot.classList.contains("bg-current")) return true;
      expect(dot).toHaveClass("bg-sub-alt");
      return false;
    });
  });
}

function hasWinsHeader(container: HTMLElement): boolean {
  return [...container.querySelectorAll("thead td")].some(
    (td) => td.textContent === "wins",
  );
}

describe("TribeResultTop wins column", () => {
  beforeEach(() => {
    enterRoom([makeUser("a", { isLeader: true }), makeUser("b")], {
      tribeMode: firstTo3,
    });
  });

  it("isn't shown in single mode", () => {
    enterRoom([makeUser("a", { wins: 1 }), makeUser("b")]);
    startRace();
    const { container } = render(() => <TribeResultTop />);

    expect(hasWinsHeader(container)).toBe(false);
    expect(rowDots(container)).toEqual([undefined, undefined]);
  });

  it("isn't shown before the first match", () => {
    startRace();
    const { container } = render(() => <TribeResultTop />);

    expect(hasWinsHeader(container)).toBe(false);
    expect(rowDots(container)).toEqual([undefined, undefined]);
  });

  it("shows first to dots per member, filled per win", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    finishRace({
      positions: { 1: [{ id: "b" }], 2: [{ id: "a" }] },
      wins: { a: 1, b: 2 },
    });
    const { container } = render(() => <TribeResultTop />);

    expect(hasWinsHeader(container)).toBe(true);
    // sorted by position: b first
    expect(rowDots(container)).toEqual([
      [true, true, false],
      [true, false, false],
    ]);
  });

  it("keeps the final wins after the match ended", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    finishRace({ wins: { a: 3, b: 0 }, matchOver: true });
    TribeState.endMatch();
    const { container } = render(() => <TribeResultTop />);

    expect(rowDots(container)).toEqual([
      [true, true, true],
      [false, false, false],
    ]);
  });

  it("keeps a member who left after the match was over as they were", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    TribeState.updateUser("b", {
      isFinished: true,
      result: {
        wpm: 80,
        acc: 97,
        raw: 82,
        consistency: 70,
        charStats: [1, 0, 0, 0],
        resolve: { login: false, bailedOut: false },
      } as User["result"],
    });
    finishRace({
      positions: { 1: [{ id: "b" }], 2: [{ id: "a" }] },
      wins: { a: 0, b: 3 },
      matchOver: true,
    });
    TribeState.endMatch();
    TribeState.removeUser("b");
    const { container } = render(() => <TribeResultTop />);

    expect(rowDots(container)).toEqual([
      [true, true, true],
      [false, false, false],
    ]);
    const winner = container.querySelector("tbody tr");
    expect(winner).not.toHaveClass("opacity-25");
    expect(winner?.textContent).toContain("80");
    expect(
      winner?.querySelector('[data-ui-element="tribeResultLeft"]'),
    ).not.toBeNull();
    // the other, still in the room
    expect(
      container
        .querySelectorAll("tbody tr")[1]
        ?.querySelector('[data-ui-element="tribeResultLeft"]'),
    ).toBeNull();
  });

  it("marks a member who left mid-race", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    TribeState.removeUser("b");
    const { container } = render(() => <TribeResultTop />);

    expect(
      container.querySelectorAll('[data-ui-element="tribeResultLeft"]'),
    ).toHaveLength(1);
  });

  it("shows no dots for a member who left", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    TribeState.removeUser("b");
    const { container } = render(() => <TribeResultTop />);

    expect(rowDots(container)).toEqual([[false, false, false], undefined]);
  });
});

/** Each row's health bar fill width and damage text. Undefined without a bar. */
function rowHealth(
  container: HTMLElement,
): ({ width: string; damage: string } | undefined)[] {
  return [...container.querySelectorAll("tbody tr")].map((row) => {
    const bar = row.querySelector<HTMLElement>(
      '[data-ui-element="tribeHealthBar"]',
    );
    if (bar === null) return undefined;
    const fill = bar.firstElementChild as HTMLElement;
    return {
      width: fill.style.width,
      damage: bar.nextElementSibling?.textContent ?? "",
    };
  });
}

function hasHeader(container: HTMLElement, text: string): boolean {
  return [...container.querySelectorAll("thead td")].some(
    (td) => td.textContent === text,
  );
}

describe("TribeResultTop health column", () => {
  beforeEach(() => {
    enterRoom([makeUser("a", { isLeader: true }), makeUser("b")], {
      tribeMode: health1000,
    });
  });

  it("isn't shown before the first match", () => {
    startRace();
    const { container } = render(() => <TribeResultTop />);

    expect(hasHeader(container, "health")).toBe(false);
    expect(rowHealth(container)).toEqual([undefined, undefined]);
  });

  it("shows health right after the name, with this race's damage", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    finishRace({
      positions: { 1: [{ id: "b" }], 2: [{ id: "a" }] },
      health: { a: 750, b: 1000 },
      damage: { a: 250, b: 0 },
    });
    const { container } = render(() => <TribeResultTop />);

    expect(hasHeader(container, "health")).toBe(true);
    expect(hasHeader(container, "wins")).toBe(false);
    // sorted by position: b first, no damage shown for 0
    expect(rowHealth(container)).toEqual([
      { width: "100%", damage: "" },
      { width: "75%", damage: "−250" },
    ]);
    const cells = container.querySelectorAll("tbody tr")[1]?.children;
    expect(
      cells?.[1]?.querySelector('[data-ui-element="tribeHealthBar"]'),
    ).not.toBeNull();
  });

  it("shows an empty bar for a member eliminated by this race", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    finishRace({
      positions: { 1: [{ id: "b" }], 2: [{ id: "a" }] },
      health: { a: 0, b: 1000 },
      damage: { a: 1000, b: 0 },
      eliminated: ["a"],
      matchOver: true,
    });
    TribeState.endMatch();
    const { container } = render(() => <TribeResultTop />);

    expect(rowHealth(container)).toEqual([
      { width: "100%", damage: "" },
      { width: "0%", damage: "−1000" },
    ]);
  });

  it("places the eliminated by elimination, the first eliminated last", () => {
    enterRoom(
      [makeUser("a", { isLeader: true }), makeUser("b"), makeUser("c")],
      {
        tribeMode: health1000,
      },
    );
    TribeState.startMatch(["a", "b", "c"]);
    startRace();
    finishRace({
      positions: { 1: [{ id: "c" }], 2: [{ id: "b" }], 3: [{ id: "a" }] },
      health: { a: 0, b: 500, c: 1000 },
      eliminated: ["a"],
    });
    startRace();
    finishRace({
      positions: { 1: [{ id: "c" }], 2: [{ id: "b" }] },
      health: { b: 0, c: 1000 },
      eliminated: ["b"],
      matchOver: true,
    });
    const { container } = render(() => <TribeResultTop />);

    const rows = [...container.querySelectorAll("tbody tr")].map((row) => [
      row.querySelector("td")?.textContent,
      row.querySelector("td.w-16")?.textContent,
    ]);
    expect(rows).toEqual([
      ["c", "1st"],
      ["b", "2nd"],
      ["a", "3rd"],
    ]);
  });

  it("keeps an eliminated member who left in the standings", () => {
    enterRoom(
      [makeUser("a", { isLeader: true }), makeUser("b"), makeUser("c")],
      { tribeMode: health1000 },
    );
    TribeState.startMatch(["a", "b", "c"]);
    startRace();
    finishRace({
      positions: { 1: [{ id: "a" }], 2: [{ id: "b" }], 3: [{ id: "c" }] },
      health: { a: 1000, b: 500, c: 0 },
      eliminated: ["c"],
    });
    TribeState.removeUser("c");
    startRace();
    finishRace({
      positions: { 1: [{ id: "a" }], 2: [{ id: "b" }] },
      health: { a: 1000, b: 0 },
      eliminated: ["b"],
      matchOver: true,
    });
    TribeState.endMatch(["a"]);
    const { container } = render(() => <TribeResultTop />);

    const rows = [...container.querySelectorAll("tbody tr")].map((row) => [
      row.querySelector("td")?.textContent,
      row.querySelector("td.w-16")?.textContent,
    ]);
    expect(rows).toEqual([
      ["a", "1st"],
      ["b", "2nd"],
      ["c", "3rd"],
    ]);
  });

  it("keeps the results of a member who left after this race eliminated them", () => {
    enterRoom(
      [makeUser("a", { isLeader: true }), makeUser("b"), makeUser("c")],
      { tribeMode: health1000 },
    );
    TribeState.startMatch(["a", "b", "c"]);
    startRace();
    TribeState.updateUser("c", {
      isFinished: true,
      result: {
        wpm: 61,
        acc: 95,
        raw: 63,
        consistency: 70,
        charStats: [1, 0, 0, 0],
        resolve: { login: false, bailedOut: false },
      } as User["result"],
    });
    finishRace({
      positions: { 1: [{ id: "a" }], 2: [{ id: "b" }], 3: [{ id: "c" }] },
      health: { a: 1000, b: 500, c: 0 },
      eliminated: ["c"],
    });
    TribeState.removeUser("c");
    const { container } = render(() => <TribeResultTop />);

    const row = [...container.querySelectorAll("tbody tr")].find(
      (r) => r.querySelector("td")?.textContent === "c",
    );
    expect(row?.textContent).toContain("61");
  });

  it("shows no bar for a member who left", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    TribeState.removeUser("b");
    const { container } = render(() => <TribeResultTop />);

    expect(rowHealth(container)).toEqual([
      { width: "100%", damage: "" },
      undefined,
    ]);
  });
});

describe("TribeResultTop timer", () => {
  function timer(container: HTMLElement): HTMLElement | null {
    return container.querySelector('[data-ui-element="tribeResultsTimer"]');
  }

  beforeEach(() => {
    TribeState.setNextRaceCountdown(undefined);
    enterRoom([makeUser("a", { isLeader: true }), makeUser("b")], {
      tribeMode: firstTo3,
    });
  });

  it("shows the next race countdown during a match", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    finishRace({ wins: { a: 1, b: 0 } });
    const { container } = render(() => <TribeResultTop />);

    expect(timer(container)).toHaveClass("opacity-0");

    TribeState.setNextRaceCountdown("7");
    expect(timer(container)).toHaveTextContent("Next race in: 7s");
    expect(timer(container)).not.toHaveClass("opacity-0");
  });

  it("keeps the last countdown's text while fading out", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    finishRace({ wins: { a: 1, b: 0 } });
    const { container } = render(() => <TribeResultTop />);

    TribeState.setNextRaceCountdown("1");
    TribeState.setNextRaceCountdown(undefined);
    expect(timer(container)).toHaveTextContent("Next race in: 1s");
    expect(timer(container)).toHaveClass("opacity-0");
  });

  it("shows the results timer outside a match", () => {
    startRace();
    finishRace({});
    const { container } = render(() => <TribeResultTop />);

    TribeState.setResultsTimer({
      label: "Time left for everyone to get ready",
      value: "12",
    });
    expect(timer(container)).toHaveTextContent(
      "Time left for everyone to get ready: 12s",
    );
  });
});

describe("TribeResultTop time column", () => {
  function finish(id: string, testDuration: number): void {
    TribeState.updateUser(id, {
      isFinished: true,
      result: {
        wpm: 50,
        acc: 90,
        raw: 55,
        consistency: 80,
        testDuration,
        charStats: [1, 0, 0, 0],
        resolve: { failed: true, failedReason: "difficulty" },
      } as unknown as User["result"],
    });
  }

  function rowTimes(container: HTMLElement): (string | undefined)[] {
    return [...container.querySelectorAll("tbody tr")].map((row) =>
      [...row.querySelectorAll("td")]
        .map((td) => td.textContent ?? "")
        .find((text) => /^\d+s$/.test(text)),
    );
  }

  it("shows each racer's time in infinite races", () => {
    enterRoom([makeUser("a"), makeUser("b")], {
      config: { mode: "time", time: 0 } as Room["config"],
    });
    startRace();
    finish("a", 47.4);
    finish("b", 12.6);
    const { container } = render(() => <TribeResultTop />);

    expect(hasHeader(container, "time")).toBe(true);
    expect(rowTimes(container)).toEqual(["47s", "13s"]);
  });

  it("isn't shown in races with an end", () => {
    enterRoom([makeUser("a")]);
    startRace();
    finish("a", 15);
    const { container } = render(() => <TribeResultTop />);

    expect(hasHeader(container, "time")).toBe(false);
    expect(rowTimes(container)).toEqual([undefined]);
  });
});

describe("TribeResultTop matchmaking practice", () => {
  it("shows only the wait above a practice's result", () => {
    enterRoom([makeUser("a"), makeUser("b")], {
      type: "mm",
      state: "RACE_COUNTDOWN",
    });
    TribeState.resetUsersForRace();
    TribeState.setPracticeShown(true);
    const { container } = render(() => <TribeResultTop />);

    expect(container.querySelector("table")).toBeNull();
    expect(container).toHaveTextContent("Match found");
  });

  it("keeps the practice's view as the room locks, until the race swaps in", () => {
    enterRoom([makeUser("a"), makeUser("b")], {
      type: "mm",
      state: "RACE_COUNTDOWN",
    });
    TribeState.resetUsersForRace();
    TribeState.setPracticeShown(true);
    const { container } = render(() => <TribeResultTop />);

    TribeState.setMatchmakingLocked(true);
    expect(container.querySelector("table")).toBeNull();

    TribeState.setPracticeShown(false);
    expect(container.querySelector("table")).not.toBeNull();
  });
});

describe("TribeResultTop match standings", () => {
  /** Each row's name, position and +1. */
  function rows(container: HTMLElement): (string | undefined)[][] {
    return [...container.querySelectorAll("tbody tr")].map((row) => [
      row.querySelector("td")?.textContent,
      row.querySelector("td.w-16")?.textContent,
      (row.textContent ?? "").includes("+1") ? "+1" : "",
    ]);
  }

  const four = (): User[] => [
    makeUser("a", { isLeader: true }),
    makeUser("b"),
    makeUser("c"),
    makeUser("d"),
  ];

  it("hides positions mid-match: wins order, +1 for the race's win", () => {
    enterRoom(four(), { tribeMode: firstTo3 });
    TribeState.startMatch(["a", "b", "c", "d"]);
    startRace();
    finishRace({
      positions: {
        1: [{ id: "c" }],
        2: [{ id: "a" }],
        3: [{ id: "b" }],
        4: [{ id: "d" }],
      },
      wins: { a: 0, b: 0, c: 1, d: 0 },
    });
    startRace();
    finishRace({
      positions: {
        1: [{ id: "b" }],
        2: [{ id: "d" }],
        3: [{ id: "a" }],
        4: [{ id: "c" }],
      },
      wins: { a: 0, b: 1, c: 1, d: 0 },
    });
    const { container } = render(() => <TribeResultTop />);

    expect(hasHeader(container, "position")).toBe(false);
    expect(container.querySelector("tbody .fa-crown.relative")).toBeNull();
    // by wins, then this race's position
    expect(rows(container)).toEqual([
      ["b", undefined, "+1"],
      ["c", undefined, ""],
      ["d", undefined, ""],
      ["a", undefined, ""],
    ]);
  });

  it("places a finished match by wins, ties sharing a place", () => {
    enterRoom(four(), { tribeMode: firstTo3 });
    TribeState.startMatch(["a", "b", "c", "d"]);
    startRace();
    finishRace({ wins: { a: 2, b: 1, c: 1, d: 0 } });
    startRace();
    finishRace({
      positions: {
        1: [{ id: "a" }],
        2: [{ id: "d" }],
        3: [{ id: "b" }],
        4: [{ id: "c" }],
      },
      wins: { a: 3, b: 1, c: 1, d: 0 },
      matchOver: true,
    });
    TribeState.endMatch(["a"]);
    const { container } = render(() => <TribeResultTop />);

    expect(hasHeader(container, "position")).toBe(true);
    expect(rows(container)).toEqual([
      ["a", "1st", "+1"],
      ["b", "2nd", ""],
      ["c", "2nd", ""],
      ["d", "4th", ""],
    ]);
  });

  it("places those eliminated by the same race together", () => {
    enterRoom(four(), { tribeMode: health1000 });
    TribeState.startMatch(["a", "b", "c", "d"]);
    startRace();
    finishRace({
      positions: {
        1: [{ id: "a" }],
        2: [{ id: "b" }],
        3: [{ id: "c" }],
        4: [{ id: "d" }],
      },
      health: { a: 1000, b: 500, c: 0, d: 0 },
      eliminated: ["d", "c"],
    });
    startRace();
    finishRace({
      positions: { 1: [{ id: "a" }], 2: [{ id: "b" }] },
      health: { a: 1000, b: 0 },
      eliminated: ["b"],
      matchOver: true,
    });
    const { container } = render(() => <TribeResultTop />);

    expect(rows(container)).toEqual([
      ["a", "1st", ""],
      ["b", "2nd", ""],
      ["c", "3rd", ""],
      ["d", "3rd", ""],
    ]);
  });
});

describe("TribeResultTop avatars", () => {
  it("shows a signed-in player's discord avatar, a guest the icon", () => {
    enterRoom([
      makeUser("a", {
        discordId: "123456789012345678",
        discordAvatar: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      }),
      makeUser("b"),
    ]);
    startRace();
    finishRace({ positions: { 1: [{ id: "a" }], 2: [{ id: "b" }] } });
    const { container } = render(() => <TribeResultTop />);
    const images = [...container.querySelectorAll("img")];

    expect(images).toHaveLength(1);
    expect(images[0]?.getAttribute("src")).toContain(
      "avatars/123456789012345678/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png",
    );
  });
});
