import { Collection } from "mongodb";
import * as db from "../init/db";

export type DBError = {
  _id: string; //we are using uuid here, not objectIds
  timestamp: number;
  status: number;
  uid: string;
  message: string;
  stack?: string;
  endpoint: string;
  method: string;
  url: string;
};

const PAGE_SIZE = 100;

const getCollection = (): Collection<DBError> =>
  db.collection<DBError>("errors");

export async function add(error: DBError): Promise<void> {
  await getCollection().insertOne(error);
}

/** Newest first */
export async function getPage(offset: number): Promise<DBError[]> {
  return await getCollection()
    .find()
    .sort({ timestamp: -1, _id: -1 })
    .skip(offset)
    // without an index, later pages don't fit into memory
    .allowDiskUse()
    .limit(PAGE_SIZE)
    .toArray();
}
