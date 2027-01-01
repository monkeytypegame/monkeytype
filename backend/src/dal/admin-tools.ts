import { AddToolRequest, AdminTool } from "@monkeytype/contracts/admin";
import { Collection, ObjectId } from "mongodb";
import * as db from "../init/db";
import MonkeyError from "../utils/error";

type DBAdminTool = AddToolRequest & { _id: ObjectId };

/** Links that owners add, next to the ones that are built into the panel. */
const getCollection = (): Collection<DBAdminTool> =>
  db.adminPanelCollection<DBAdminTool>("admin-tools");

export async function getAll(): Promise<AdminTool[]> {
  const tools = await getCollection().find().sort({ _id: 1 }).toArray();
  return tools.map(({ _id, name, url }) => ({
    _id: _id.toHexString(),
    name,
    url,
  }));
}

export async function add({ name, url }: AddToolRequest): Promise<void> {
  await getCollection().insertOne({ _id: new ObjectId(), name, url });
}

export async function remove(id: string): Promise<AddToolRequest> {
  const tool = await getCollection().findOneAndDelete({
    _id: new ObjectId(id),
  });
  if (tool === null) throw new MonkeyError(404, "Link not found");
  return { name: tool.name, url: tool.url };
}
