// static json (layouts...) read from disk, the test state module loads some
import "../../../__harness__/mock-static";
import { render } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it } from "vitest";

import { TribeBars } from "../../../../src/ts/components/pages/tribe/TribeBars";
import * as TribeState from "../../../../src/ts/states/tribe";
import {
  enterRoom,
  firstTo3,
  makeUser,
  startRace,
} from "../../../__harness__/tribe-room";

const noCrowns = { wpm: [], acc: [], raw: [], consistency: [] };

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
    TribeState.setFinalPositions({}, noCrowns, { a: 2, b: 1 }, false);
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
