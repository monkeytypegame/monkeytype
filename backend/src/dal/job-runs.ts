import { Collection } from "mongodb";
import { tryCatch } from "@monkeytype/util/trycatch";
import * as db from "../init/db";
import Logger from "../utils/logger";

export type JobName =
  | "update-leaderboards"
  | "delete-old-logs"
  | "daily-leaderboard-results"
  | "weekly-xp-leaderboard-results"
  | "send-emails";

/** Separate times, so that a later success doesn't hide a failure. */
export type DBJobRun = {
  _id: JobName;
  lastSuccess?: number;
  lastFailure?: number;
};

const getCollection = (): Collection<DBJobRun> =>
  db.collection<DBJobRun>("job-runs");

/** Runs a job and saves when it finished, for the admin panel. */
export async function recordJobRun(
  name: JobName,
  job: () => Promise<void>,
): Promise<void> {
  let result: "lastSuccess" | "lastFailure" = "lastFailure";
  try {
    await job();
    result = "lastSuccess";
  } finally {
    const { error } = await tryCatch(
      getCollection().updateOne(
        { _id: name },
        { $set: { [result]: Date.now() } },
        { upsert: true },
      ),
    );
    if (error) {
      Logger.error(`Could not record the run of ${name}: ${error.message}`);
    }
  }
}

export async function getAll(): Promise<DBJobRun[]> {
  return await getCollection().find().toArray();
}
