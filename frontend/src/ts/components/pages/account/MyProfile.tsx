import type { RankAndCount } from "@monkeytype/schemas/users";

import { useQuery } from "@tanstack/solid-query";
import { createMemo, JSXElement, Show } from "solid-js";

import { getRankQueryOptions } from "../../../queries/leaderboards";
import { getUserData } from "../../../queries/user";
import { UserProfile } from "../profile/UserProfile";

function hasEnglishTimePb(mode2: "15" | "60"): boolean {
  const user = getUserData();
  if (user === undefined) return false;
  if (user.banned || user.lbOptOut) return false;
  return (user.personalBests.time[mode2] ?? []).some(
    (pb) => pb.language === "english" && !pb.lazyMode,
  );
}

function toRankAndCount(
  data: { rank: number; count?: number } | null | undefined,
): RankAndCount | undefined {
  if (data === null || data === undefined || data.count === undefined) {
    return undefined;
  }
  return { rank: data.rank, count: data.count };
}

export function MyProfile(): JSXElement {
  const rank15 = useQuery(() => ({
    ...getRankQueryOptions({
      type: "allTime",
      mode: "time",
      mode2: "15",
      language: "english",
      previous: false,
    }),
    enabled: hasEnglishTimePb("15"),
  }));

  const rank60 = useQuery(() => ({
    ...getRankQueryOptions({
      type: "allTime",
      mode: "time",
      mode2: "60",
      language: "english",
      previous: false,
    }),
    enabled: hasEnglishTimePb("60"),
  }));

  const profile = createMemo(() => {
    const user = getUserData();
    if (user === undefined) return undefined;
    const top15 = hasEnglishTimePb("15")
      ? toRankAndCount(rank15.data)
      : undefined;
    const top60 = hasEnglishTimePb("60")
      ? toRankAndCount(rank60.data)
      : undefined;
    const allTimeLbs = {
      time: {
        "15": {
          ...user.allTimeLbs?.time?.["15"],
          ...(top15 !== undefined && { english: top15 }),
        },
        "60": {
          ...user.allTimeLbs?.time?.["60"],
          ...(top60 !== undefined && { english: top60 }),
        },
      },
    };
    return { ...user, allTimeLbs };
  });

  return (
    <Show when={profile()} fallback="no user found">
      {(p) => <UserProfile profile={p()} isAccountPage />}
    </Show>
  );
}
