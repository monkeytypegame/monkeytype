import type { HistoryState } from "@tanstack/solid-router";

// the history state tribe's navigations carry (see tribe/navigate.ts). Not a
// HistoryState augmentation: @tanstack/history isn't a direct dependency
type TribeHistoryState = { tribeOverride?: boolean };

/** The history state of a navigation by tribe. */
export function tribeNavigationState(): HistoryState {
  const state: TribeHistoryState = { tribeOverride: true };
  return state as HistoryState;
}

/** Whether tribe made the navigation to `state`'s location: the room's guards let it through. */
export function isTribeNavigation(state: HistoryState): boolean {
  return (state as TribeHistoryState).tribeOverride === true;
}
