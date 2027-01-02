import { AuditChange } from "@monkeytype/contracts/admin";
import { Collection, ObjectId } from "mongodb";
import * as db from "../init/db";
import { isDevEnvironment } from "../utils/misc";
import { redact } from "../utils/redact";

export type DBAuditEntry = {
  _id: ObjectId;
  timestamp: number;
  actor: string;
  action: string;
  success: boolean;
  target: string[];
  changes: AuditChange[];
};

const PAGE_SIZE = 50;

const getCollection = (): Collection<DBAuditEntry> =>
  db.adminPanelCollection<DBAuditEntry>("admin-audit-log");

export async function add(
  entry: Omit<DBAuditEntry, "_id" | "timestamp">,
): Promise<void> {
  await getCollection().insertOne({
    _id: new ObjectId(),
    timestamp: Date.now(),
    ...redact(entry),
  });
}

/** Newest first */
export async function getPage(offset: number): Promise<DBAuditEntry[]> {
  return await getCollection()
    .find()
    .sort({ timestamp: -1, _id: -1 })
    .skip(offset)
    .limit(PAGE_SIZE)
    .toArray();
}

export async function createIndicies(): Promise<void> {
  // In production its user can only read and add entries. With a unique index it
  // could block new ones. The admin panel's readme has the command for it.
  if (!isDevEnvironment()) return;
  await getCollection().createIndex({ timestamp: -1, _id: -1 });
}
