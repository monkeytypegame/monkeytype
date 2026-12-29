import { navigate } from "../router/navigate";
import { getRoom, isWatchingRoom } from "../states/tribe";
import { getRoutePage } from "../states/router";
import { restartTest } from "../test/test-logic";
import { tribeNavigationState } from "./navigation-state";

/**
 * Tribe's own navigations: the room's guards (the test route's redirect, the
 * history blocker during a race) let them through. The tribe page's url
 * carries the room's id while in one.
 */
export async function navigateTribe(
  to: "/" | "/tribe",
  options: { replace?: boolean } = {},
): Promise<void> {
  const common = {
    state: tribeNavigationState(),
    ignoreBlocker: true,
    replace: options.replace,
  };
  if (to === "/") {
    await navigate({ to: "/", ...common });
    return;
  }
  await navigate({
    to: "/tribe/{-$roomId}",
    // watching: the url would join it as a player
    params: { roomId: isWatchingRoom() ? undefined : getRoom()?.id },
    ...common,
  });
}

/**
 * Opens the test page for the race, or restarts the test if it's open: the
 * result (or test) fades out and the race's test fades in.
 */
export async function openRaceTest(): Promise<void> {
  if (getRoutePage() === "test") {
    await restartTest({ tribeOverride: true });
    return;
  }
  await navigateTribe("/");
}
