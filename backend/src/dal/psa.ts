import { PSA } from "@monkeytype/schemas/psas";
import { ObjectId } from "mongodb";
import * as db from "../init/db";
import MonkeyError from "../utils/error";
import { WithObjectId } from "../utils/misc";

export type DBPSA = WithObjectId<PSA>;

export async function get(): Promise<DBPSA[]> {
  return await db.collection<DBPSA>("psa").find().toArray();
}

export async function add(psa: Omit<DBPSA, "_id">): Promise<void> {
  await db.collection<DBPSA>("psa").insertOne({ ...psa, _id: new ObjectId() });
}

export async function remove(id: string): Promise<DBPSA> {
  const psa = await db
    .collection<DBPSA>("psa")
    .findOneAndDelete({ _id: new ObjectId(id) });
  if (psa === null) throw new MonkeyError(404, "PSA not found");
  return psa;
}
