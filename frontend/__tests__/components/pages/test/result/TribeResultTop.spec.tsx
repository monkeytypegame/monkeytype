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

import { TribeResultTop } from "../../../../../src/ts/components/pages/test/result/TribeResultTop";
import * as TribeState from "../../../../../src/ts/states/tribe";
import {
  enterRoom,
  firstTo3,
  makeUser,
  startRace,
} from "../../../../__harness__/tribe-room";

const noCrowns = { wpm: [], acc: [], raw: [], consistency: [] };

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
    TribeState.setFinalPositions(
      {
        1: [{ id: "b", newPoints: 1, newPointsTotal: 1 }],
        2: [{ id: "a", newPoints: 0, newPointsTotal: 0 }],
      },
      noCrowns,
      { a: 1, b: 2 },
      false,
    );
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
    TribeState.setFinalPositions({}, noCrowns, { a: 3, b: 0 }, true);
    TribeState.endMatch();
    const { container } = render(() => <TribeResultTop />);

    expect(rowDots(container)).toEqual([
      [true, true, true],
      [false, false, false],
    ]);
  });

  it("shows no dots for a member who left", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    TribeState.removeUser("b");
    const { container } = render(() => <TribeResultTop />);

    expect(rowDots(container)).toEqual([[false, false, false], undefined]);
  });
});
