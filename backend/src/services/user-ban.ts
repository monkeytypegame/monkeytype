import { Configuration } from "@monkeytype/schemas/configuration";
import { addImportantLog } from "../dal/logs";
import * as UserDAL from "../dal/user";
import GeorgeQueue from "../queues/george-queue";
import { purgeUserFromDailyLeaderboards } from "../utils/daily-leaderboards";
import { purgeUserFromXpLeaderboards } from "./weekly-xp-leaderboard";

/** @param onSaved called before the rest, which can still fail */
export async function setUserBanned(
  { uid, discordId }: Pick<UserDAL.DBUser, "uid" | "discordId">,
  banned: boolean,
  configuration: Configuration,
  onSaved?: () => void,
): Promise<void> {
  await UserDAL.setBanned(uid, banned);
  onSaved?.();
  if (discordId !== undefined && discordId !== "") {
    await GeorgeQueue.userBanned(discordId, banned);
  }

  if (banned) {
    await Promise.all([
      purgeUserFromDailyLeaderboards(uid, configuration.dailyLeaderboards),
      purgeUserFromXpLeaderboards(uid, configuration.leaderboards.weeklyXp),
    ]);
  }

  void addImportantLog("user_ban_toggled", { banned }, uid);
}
