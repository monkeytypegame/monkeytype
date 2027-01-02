import { ShortLink } from "@monkeytype/contracts/admin";
import { createHash } from "crypto";
import { Collection, MongoServerError, ObjectId, WithId } from "mongodb";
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

/** The same for the same path, so that it can't be added twice at once. */
const getId = (path: string): ObjectId =>
  new ObjectId(createHash("sha256").update(path).digest("hex").slice(0, 24));

const alreadyExists = (): MonkeyError =>
  new MonkeyError(409, "This link already exists");
const DUPLICATE_KEY = 11000;

export async function add(
  link: Pick<ShortLink, "path" | "target" | "serverSide">,
): Promise<void> {
  try {
    const { upsertedCount } = await getCollection().updateOne(
      { path: link.path },
      {
        $setOnInsert: {
          _id: getId(link.path),
          ...link,
          created: Date.now(),
          totalClicks: 0,
        },
      },
      { upsert: true },
    );
    if (upsertedCount === 0) throw alreadyExists();
  } catch (e) {
    if (e instanceof MongoServerError && e.code === DUPLICATE_KEY) {
      throw alreadyExists();
    }
    throw e;
  }
}

export async function remove(path: string): Promise<ShortLink> {
  const link = await getCollection().findOneAndDelete({ path });
  if (link === null) throw new MonkeyError(404, "Link not found");
  return link;
}
