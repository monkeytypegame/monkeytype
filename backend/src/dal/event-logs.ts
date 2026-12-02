import { Binary, Collection, ObjectId } from "mongodb";
import * as db from "../init/db";
import { SavedEventLogSlot } from "@monkeytype/schemas/event-log";
import { Language } from "@monkeytype/schemas/languages";

/** A user's saved event log, as bytes, with its result's metadata. */
export type DBEventLog = {
  _id: ObjectId;
  uid: string;
  slot: SavedEventLogSlot;
  wpm: number;
  acc: number;
  timestamp: number;
  resultId: string;
  language: Language;
  punctuation: boolean;
  numbers: boolean;
  /** the compressed event log base64-decoded: `MTEVENTLOG//` marker bytes, then gzip */
  eventLog: Binary;
};

export type SavedEventLogEntry = Omit<DBEventLog, "_id" | "eventLog"> & {
  eventLog: Uint8Array;
};

const getCollection = (): Collection<DBEventLog> =>
  db.collection<DBEventLog>("eventLogs");

/**
 * Save the log when the user has none in its slot or a slower one. A tie keeps
 * the older log.
 * @returns whether the log was saved
 */
export async function saveIfFaster(
  entry: SavedEventLogEntry,
): Promise<boolean> {
  const { uid, slot, ...rest } = entry;
  const filter = { uid, slot, wpm: { $lt: entry.wpm } };
  const update = { $set: { ...rest, eventLog: new Binary(entry.eventLog) } };
  try {
    await getCollection().updateOne(filter, update, { upsert: true });
    return true;
  } catch (e) {
    // oxlint-disable-next-line no-unsafe-member-access
    if (e.name !== "MongoServerError" || e.code !== 11000) throw e;
    // no slower log matched, so the upsert inserted and hit the unique index:
    // a log exists. It is usually equal or faster (not an error), but a
    // concurrent slower one may have just been inserted: compare again.
    const { matchedCount } = await getCollection().updateOne(filter, update);
    return matchedCount > 0;
  }
}

export async function get(
  uid: string,
  slot: SavedEventLogSlot,
): Promise<DBEventLog | null> {
  return await getCollection().findOne({ uid, slot });
}

export async function deleteAll(uid: string): Promise<void> {
  await getCollection().deleteMany({ uid });
}

export async function createIndicies(): Promise<void> {
  await getCollection().createIndex({ uid: 1, slot: 1 }, { unique: true });
}

export const __testing = {
  getCollection,
};
