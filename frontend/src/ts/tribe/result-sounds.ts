import type { TribeSoundName } from "./tribe-sound";
import type { FinalPositionsData } from "./types";

/**
 * The sounds of a race's final results for a player: the race's, then at most
 * one about what it did to them. A match's winner gets none here: the match's
 * end plays the fanfare.
 */
export function getResultSounds(
  data: FinalPositionsData,
  options: {
    selfId: string | undefined;
    // raced: false for spectators
    isRacer: boolean;
    racerCount: number;
    isMatch: boolean;
    // someone got a race win away from the match with this race
    isNewMatchPoint: boolean;
  },
): { race?: TribeSoundName; extra?: TribeSoundName } {
  const { selfId, isRacer } = options;
  if (selfId !== undefined && data.eliminated.includes(selfId)) {
    return { race: "eliminated" };
  }

  const hasWon =
    isRacer && (data.positions[1]?.some((user) => user.id === selfId) ?? false);
  if (hasWon && options.isMatch && data.matchOver) return {};

  let extra: TribeSoundName | undefined;
  if (isRacer && selfId !== undefined && (data.damage[selfId] ?? 0) > 0) {
    extra = "health_loss";
  } else if (options.isNewMatchPoint) {
    extra = "match_point";
  } else if (
    isRacer &&
    selfId !== undefined &&
    // alone, every crown is theirs
    options.racerCount > 1 &&
    Object.values(data.miniCrowns).some((ids) => ids.includes(selfId))
  ) {
    extra = "crown";
  }
  return { race: hasWon ? "finish_win" : "finish", extra };
}
