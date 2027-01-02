import { Collection, ObjectId } from "mongodb";
import * as db from "../init/db";
import Logger from "../utils/logger";
import { redact } from "../utils/redact";

type DbLog = {
  _id: ObjectId;
  type?: string;
  timestamp: number;
  uid: string;
  important?: boolean;
  event: string;
  message: string | Record<string, unknown>;
};

export const getLogsCollection = (): Collection<DbLog> =>
  db.collection<DbLog>("logs");

async function insertIntoDb(
  event: string,
  rawMessage: string | Record<string, unknown>,
  uid = "",
  important = false,
  print = true,
): Promise<void> {
  const message = redact(rawMessage);
  const dbLog: DbLog = {
    _id: new ObjectId(),
    timestamp: Date.now(),
    uid: uid ?? "",
    event: event,
    message: message,
    important: important,
  };

  if (!important) delete dbLog.important;

  if (print) {
    const stringified = JSON.stringify(message);

    Logger.info(
      `${event}\t${uid}\t${
        stringified.length > 100
          ? `${stringified.slice(0, 100)}...`
          : stringified
      }`,
    );
  }

  await getLogsCollection().insertOne(dbLog);
}

export async function addLog(
  event: string,
  message: string | Record<string, unknown>,
  uid = "",
): Promise<void> {
  await insertIntoDb(event, message, uid);
}

/** Same as addLog, but only stores the log. For things already logged elsewhere. */
export async function addLogWithoutPrinting(
  event: string,
  message: string | Record<string, unknown>,
  uid = "",
): Promise<void> {
  await insertIntoDb(event, message, uid, false, false);
}

export async function addImportantLog(
  event: string,
  message: string | Record<string, unknown>,
  uid = "",
): Promise<void> {
  await insertIntoDb(event, message, uid, true);
}

const USER_LOGS_PAGE_SIZE = 100;
/** How far from `around` a log can be. */
const AROUND_RANGE = 10 * 60 * 1000;

/** Newest first */
export async function getUserLogs(
  uid: string,
  { offset, around }: { offset: number; around?: number },
): Promise<DbLog[]> {
  return await getLogsCollection()
    .find({
      uid,
      ...(around !== undefined && {
        timestamp: { $gte: around - AROUND_RANGE, $lte: around + AROUND_RANGE },
      }),
    })
    .sort({ timestamp: -1, _id: -1 })
    .skip(offset)
    .limit(USER_LOGS_PAGE_SIZE)
    .toArray();
}

export async function deleteUserLogs(uid: string): Promise<void> {
  await getLogsCollection().deleteMany({ uid });
}
