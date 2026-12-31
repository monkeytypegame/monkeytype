import {
  Collection,
  type DeleteResult,
  Filter,
  ObjectId,
  type UpdateResult,
} from "mongodb";
import MonkeyError from "../utils/error";
import * as db from "../init/db";
import { getUser, getTags } from "./user";
import { DBResult, replaceLegacyValues } from "../utils/result";
import { tryCatch } from "@monkeytype/util/trycatch";
import { createLimiter } from "../utils/concurrency";

const PARALLEL_READS = 4;
/** With fewer results than this, splitting the read isn't worth it. */
const MIN_RESULTS_FOR_PARALLEL_READS = 100;
/** For all requests together, so that they can't crowd out other queries. */
const limitParallelReads = createLimiter(16);

const RESULTS_PROJECTION = {
  chartData: 0,
  // no longer in the schema, but results saved before the bot check
  // moved to the event log still have them
  keySpacingStats: 0,
  keyDurationStats: 0,
  name: 0,
} as const;

export const getResultCollection = (): Collection<DBResult> =>
  db.collection<DBResult>("results");

export async function addResult(
  uid: string,
  result: DBResult,
): Promise<{ insertedId: ObjectId }> {
  const { data: user } = await tryCatch(getUser(uid, "add result"));

  if (!user) throw new MonkeyError(404, "User not found", "add result");
  result.uid ??= uid;
  // result.ir = true;
  const res = await getResultCollection().insertOne(result);
  return {
    insertedId: res.insertedId,
  };
}

export async function deleteAll(uid: string): Promise<DeleteResult> {
  return await getResultCollection().deleteMany({ uid });
}

export async function updateTags(
  uid: string,
  resultId: string,
  tags: string[],
): Promise<UpdateResult> {
  const result = await getResultCollection().findOne({
    _id: new ObjectId(resultId),
    uid,
  });
  if (!result) throw new MonkeyError(404, "Result not found");
  const userTags = await getTags(uid);
  const userTagIds = new Set(userTags.map((tag) => tag._id.toString()));
  let validTags = true;
  tags.forEach((tagId) => {
    if (!userTagIds.has(tagId)) validTags = false;
  });
  if (!validTags) {
    throw new MonkeyError(422, "One of the tag id's is not valid");
  }
  return await getResultCollection().updateOne(
    { _id: new ObjectId(resultId), uid },
    { $set: { tags } },
  );
}

/**
 * Adds `addTagIds` to and removes `removeTagIds` from every result in
 * `resultIds`, keeping each result's other tags. Throws if any result
 * doesn't exist (for this user) or any tag isn't one of the user's.
 */
export async function updateTagsBatch(
  uid: string,
  resultIds: string[],
  addTagIds: string[],
  removeTagIds: string[],
): Promise<UpdateResult> {
  const userTags = await getTags(uid);
  const userTagIds = new Set(userTags.map((tag) => tag._id.toString()));
  if ([...addTagIds, ...removeTagIds].some((id) => !userTagIds.has(id))) {
    throw new MonkeyError(422, "One of the tag id's is not valid");
  }

  const filter: Filter<DBResult> = {
    _id: { $in: resultIds.map((id) => new ObjectId(id)) },
    uid,
  };
  const found = await getResultCollection().countDocuments(filter);
  if (found !== new Set(resultIds).size) {
    throw new MonkeyError(404, "Result not found");
  }

  // pipeline update: add and remove in one atomic write per result
  return await getResultCollection().updateMany(filter, [
    {
      $set: {
        tags: {
          $setUnion: [
            { $setDifference: [{ $ifNull: ["$tags", []] }, removeTagIds] },
            addTagIds,
          ],
        },
      },
    },
  ]);
}

export async function getResultsByIds(
  uid: string,
  ids: string[],
): Promise<DBResult[]> {
  const results = await getResultCollection()
    .find(
      { _id: { $in: ids.map((id) => new ObjectId(id)) }, uid },
      { projection: { chartData: 0 } },
    )
    .toArray();
  return results.map(replaceLegacyValues);
}

export async function getResult(uid: string, id: string): Promise<DBResult> {
  const result = await getResultCollection().findOne({
    _id: new ObjectId(id),
    uid,
  });

  if (!result) throw new MonkeyError(404, "Result not found");
  return replaceLegacyValues(result);
}

export async function getLastResult(uid: string): Promise<DBResult> {
  const lastResult = await getResultCollection().findOne(
    { uid },
    { sort: { timestamp: -1 } },
  );

  if (lastResult === null) throw new MonkeyError(404, "No last result found");
  return replaceLegacyValues(lastResult);
}

export async function getLastResultTimestamp(uid: string): Promise<number> {
  const lastResult = await getResultCollection().findOne(
    { uid },
    {
      projection: { timestamp: 1, _id: 0 },
      sort: { timestamp: -1 },
    },
  );

  if (lastResult === null) throw new MonkeyError(404, "No last result found");
  return lastResult.timestamp;
}

export async function getResultByTimestamp(
  uid: string,
  timestamp: number,
): Promise<DBResult | null> {
  const result = await getResultCollection().findOne({ uid, timestamp });
  if (result === null) return null;
  return replaceLegacyValues(result);
}

type GetResultsOpts = {
  onOrAfterTimestamp?: number;
  limit?: number;
  offset?: number;
};

export async function getResults(
  uid: string,
  opts?: GetResultsOpts,
): Promise<DBResult[]> {
  const { onOrAfterTimestamp, offset, limit } = opts ?? {};

  const condition: Filter<DBResult> = { uid };
  if (
    onOrAfterTimestamp !== undefined &&
    onOrAfterTimestamp !== null &&
    !isNaN(onOrAfterTimestamp)
  ) {
    condition.timestamp = { $gte: onOrAfterTimestamp };
  }

  // Results with the same timestamp can be on both sides of an offset, which
  // timestamp ranges can't express. The frontend doesn't use offsets.
  const canSplit =
    (offset ?? 0) === 0 &&
    (limit === undefined || limit >= MIN_RESULTS_FOR_PARALLEL_READS);

  const results = canSplit
    ? await findInParallel(condition, limit)
    : await find(condition, limit, offset);
  return results.map(replaceLegacyValues);
}

async function find(
  condition: Filter<DBResult>,
  limit?: number,
  offset?: number,
): Promise<DBResult[]> {
  let query = getResultCollection()
    .find(condition, { projection: RESULTS_PROJECTION })
    .sort({ timestamp: -1 });

  if (limit !== undefined) {
    query = query.limit(limit);
  }
  if (offset !== undefined) {
    query = query.skip(offset);
  }

  return await query.toArray();
}

/**
 * MongoDB reads the documents of a query one after another. A user's results
 * are spread over the whole disk, so that is slow. This gets the timestamps
 * first, which only needs the index, and then reads parts at the same time.
 */
async function findInParallel(
  condition: Filter<DBResult>,
  limit?: number,
): Promise<DBResult[]> {
  let query = getResultCollection()
    .find(condition, { projection: { timestamp: 1, _id: 0 } })
    .sort({ timestamp: -1 });

  if (limit !== undefined) {
    query = query.limit(limit);
  }

  const timestamps = (await query.toArray()).map((it) => it.timestamp);
  const ranges = splitIntoRanges(
    timestamps,
    timestamps.length < MIN_RESULTS_FOR_PARALLEL_READS ? 1 : PARALLEL_READS,
  );

  const parts = await Promise.all(
    ranges.map(async ({ newest, oldest, count }) =>
      limitParallelReads(async () =>
        find(
          { ...condition, timestamp: { $lte: newest, $gte: oldest } },
          // more can have the timestamp of the last result
          count,
        ),
      ),
    ),
  );
  return parts.flat();
}

type TimestampRange = { newest: number; oldest: number; count: number };

/**
 * Splits timestamps, newest first, into up to `parts` ranges of similar size.
 * Equal timestamps are always in the same range, so that ranges don't overlap.
 */
export function splitIntoRanges(
  timestamps: number[],
  parts: number,
): TimestampRange[] {
  const size = Math.ceil(timestamps.length / parts);
  const ranges: TimestampRange[] = [];

  let start = 0;
  while (start < timestamps.length) {
    let end = Math.min(start + size, timestamps.length);
    while (end < timestamps.length && timestamps[end] === timestamps[end - 1]) {
      end++;
    }

    ranges.push({
      newest: timestamps[start] as number,
      oldest: timestamps[end - 1] as number,
      count: end - start,
    });
    start = end;
  }

  return ranges;
}
