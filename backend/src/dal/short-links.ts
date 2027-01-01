import { ShortLink } from "@monkeytype/contracts/admin";
import { Collection, ObjectId, WithId } from "mongodb";
import * as db from "../init/db";
import MonkeyError from "../utils/error";
import { omit } from "../utils/misc";

/** Shared with the mktp.co service, which redirects and counts clicks. */
const getCollection = (): Collection<WithId<ShortLink>> =>
  db.collection("links");

export async function getAll(): Promise<ShortLink[]> {
  const links = await getCollection().find().sort({ created: -1 }).toArray();
  return links.map((it) => omit(it, ["_id"]));
}

export async function add(
  link: Pick<ShortLink, "path" | "target" | "serverSide">,
): Promise<void> {
  const { upsertedCount } = await getCollection().updateOne(
    { path: link.path },
    {
      $setOnInsert: {
        _id: new ObjectId(),
        ...link,
        created: Date.now(),
        totalClicks: 0,
      },
    },
    { upsert: true },
  );
  if (upsertedCount === 0) {
    throw new MonkeyError(409, "This link already exists");
  }
}

export async function remove(path: string): Promise<ShortLink> {
  const link = await getCollection().findOneAndDelete({ path });
  if (link === null) throw new MonkeyError(404, "Link not found");
  return link;
}
