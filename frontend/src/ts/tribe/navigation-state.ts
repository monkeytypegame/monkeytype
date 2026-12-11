import type { HistoryState } from "@tanstack/solid-router";

// the history state tribe's navigations carry (see tribe/navigate.ts). Not a
// HistoryState augmentation: @tanstack/history isn't a direct dependency
type TribeHistoryState = { tribeOverride?: boolean; tribePageLoad?: string };

// history keeps the state across a reload, when tribe isn't driving the
// navigation anymore: a tribe navigation counts only in the page load it was
// made in
const pageLoad = crypto.randomUUID();

/** The history state of a navigation by tribe. */
export function tribeNavigationState(): HistoryState {
  const state: TribeHistoryState = {
    tribeOverride: true,
    tribePageLoad: pageLoad,
  };
  return state as HistoryState;
}

/**
 * Whether tribe made the navigation to `state`'s location, in this page
 * load: the room's guards let it through.
 */
export function isTribeNavigation(state: HistoryState): boolean {
  const tribeState = state as TribeHistoryState;
  return (
    tribeState.tribeOverride === true && tribeState.tribePageLoad === pageLoad
  );
}
