import { describe, expect, it } from "vitest";
import type { HistoryState } from "@tanstack/solid-router";

import {
  isTribeNavigation,
  tribeNavigationState,
} from "../../src/ts/tribe/navigation-state";

describe("isTribeNavigation", () => {
  it("is true for a navigation tribe made", () => {
    expect(isTribeNavigation(tribeNavigationState())).toBe(true);
  });

  it("is false for a plain navigation", () => {
    expect(isTribeNavigation({})).toBe(false);
  });

  it("is false for one made before a reload (history keeps the state)", () => {
    const fromEarlierPageLoad = {
      ...tribeNavigationState(),
      tribePageLoad: "an-earlier-page-load",
    } as HistoryState;
    expect(isTribeNavigation(fromEarlierPageLoad)).toBe(false);

    const fromOlderClient = { tribeOverride: true } as HistoryState;
    expect(isTribeNavigation(fromOlderClient)).toBe(false);
  });
});
