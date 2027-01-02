import { GetSystemResponse, JobStatus } from "@monkeytype/contracts/admin";
import { Configuration } from "@monkeytype/schemas/configuration";
import { tryCatch } from "@monkeytype/util/trycatch";
import { z } from "zod";
import * as JobRunsDal from "../dal/job-runs";
import { getFrontendUrl } from "../utils/misc";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

type Job = {
  /** missing if it only runs when there is something to do */
  interval?: number;
  isEnabled?: (configuration: Configuration) => boolean;
};

const JOBS: Record<JobRunsDal.JobName, Job> = {
  "update-leaderboards": { interval: 15 * MINUTE },
  "daily-leaderboard-results": {
    interval: DAY,
    isEnabled: ({ dailyLeaderboards }) =>
      dailyLeaderboards.enabled &&
      dailyLeaderboards.scheduleRewardsModeRules.length > 0,
  },
  "weekly-xp-leaderboard-results": {
    interval: 7 * DAY,
    isEnabled: (it) => it.leaderboards.weeklyXp.enabled,
  },
  "delete-old-logs": { interval: DAY },
  "send-emails": {},
};

export async function getJobs(
  configuration: Configuration,
): Promise<JobStatus[]> {
  const runs = await JobRunsDal.getAll();

  return Object.entries(JOBS).map(([name, { interval, isEnabled }]) => {
    const { lastSuccess, lastFailure } =
      runs.find((it) => it._id === name) ?? {};
    const isExpected =
      interval !== undefined &&
      lastSuccess !== undefined &&
      !configuration.maintenance &&
      (isEnabled?.(configuration) ?? true);
    return {
      name,
      lastSuccess,
      lastFailure,
      // an hour for the run itself and for a retry
      isOverdue: isExpected && Date.now() - lastSuccess > interval + HOUR,
    };
  });
}

const VersionFileSchema = z.object({ version: z.string().max(128) });

/** The site's version is a file that the browser can't read from the panel. */
export async function getSiteVersion(): Promise<
  GetSystemResponse["data"]["site"]
> {
  const { data } = await tryCatch(
    (async () => {
      const response = await fetch(`${getFrontendUrl()}/version.json`, {
        signal: AbortSignal.timeout(3000),
      });
      const { version } = VersionFileSchema.parse(await response.json());
      const deployedAt = Date.parse(
        response.headers.get("last-modified") ?? "",
      );
      return {
        version,
        ...(!Number.isNaN(deployedAt) && { deployedAt }),
      };
    })(),
  );
  return data;
}
