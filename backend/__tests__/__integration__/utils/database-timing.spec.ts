import { Queue, Worker, type ConnectionOptions } from "bullmq";
import { Collection, MongoClient } from "mongodb";
import { register } from "prom-client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getConnection } from "../../../src/init/redis";
import { trackMongoCommands } from "../../../src/utils/database-timing";
import { runWithTiming } from "../../../src/utils/request-timing";
import { redisSetup } from "../redis";

type Timing = Parameters<Parameters<typeof runWithTiming>[0]>[0];
type Doc = { n: number };

async function timed(run: () => Promise<unknown>): Promise<Timing> {
  return new Promise((resolve, reject) => {
    runWithTiming((timing) => {
      run().then(() => resolve(timing), reject);
    });
  });
}

async function getCounts(name: string): Promise<Record<string, number>> {
  const metric = await register.getSingleMetric(name)?.get();
  return Object.fromEntries(
    (metric?.values ?? [])
      .filter((it) => "metricName" in it && it.metricName === `${name}_count`)
      .map((it) => [Object.values(it.labels).join(" "), it.value]),
  );
}

describe("database timing", () => {
  let client: MongoClient;
  let collection: Collection<Doc>;

  beforeAll(async () => {
    await redisSetup();
    trackMongoCommands();
    // one connection, so that requests wait for each other's
    client = new MongoClient(process.env["TEST_DB_URL"] as string, {
      maxPoolSize: 1,
    });
    collection = client.db("timing").collection<Doc>("timing");
    await collection.insertMany(Array.from({ length: 250 }, (_, n) => ({ n })));
  });

  beforeEach(() => {
    register.resetMetrics();
  });

  afterAll(async () => {
    await client.db("timing").dropDatabase();
    await client.close();
  });

  it("keeps commands of concurrent requests apart", async () => {
    const redis = getConnection();
    const timings = await Promise.all(
      Array.from({ length: 20 }, async (_, i) =>
        timed(async () => {
          for (let n = 0; n < i; n++) await collection.findOne({ n });
          await Promise.all(
            Array.from({ length: 20 - i }, async () => redis?.get("timing")),
          );
        }),
      ),
    );

    expect(timings.map((it) => it.mongodb.calls)).toEqual(
      Array.from({ length: 20 }, (_, i) => i),
    );
    expect(timings.map((it) => it.redis.calls)).toEqual(
      Array.from({ length: 20 }, (_, i) => 20 - i),
    );
    for (const { mongodb, redis: redisTime, totalMs } of timings) {
      expect(mongodb.ms).toBeLessThanOrEqual(totalMs);
      expect(redisTime.ms).toBeGreaterThan(0);
      expect(redisTime.ms).toBeLessThanOrEqual(totalMs);
    }
  });

  it("measures a slow query only for its own request", async () => {
    const slow = timed(async () =>
      collection
        .aggregate([
          { $limit: 1 },
          {
            $set: {
              n: {
                $function: {
                  body: "function() { sleep(300) }",
                  args: [],
                  lang: "js",
                },
              },
            },
          },
        ])
        .toArray(),
    );
    const redisOnly = timed(async () => getConnection()?.get("timing"));

    expect((await slow).mongodb.ms).toBeGreaterThan(290);
    expect((await redisOnly).mongodb.ms).toBe(0);
  });

  it("attributes every batch of a cursor", async () => {
    const readAll = async (): Promise<unknown> =>
      collection.find({}, { batchSize: 100 }).toArray();
    const timings = await Promise.all([timed(readAll), timed(readAll)]);

    expect(timings.map((it) => it.mongodb.calls)).toEqual([3, 3]);
    expect(await getCounts("api_mongodb_command_duration_seconds")).toEqual({
      "timing find": 2,
      "timing getMore": 4,
    });
  });

  it("ends failed calls and passes on their errors", async () => {
    const redis = getConnection();
    const timing = await timed(async () => {
      await expect(
        collection.find({ $nope: 1 } as never).toArray(),
      ).rejects.toThrow("$nope");
      await expect(redis?.send_command("hget", "timing")).rejects.toThrow();
    });

    const { ms } = timing.mongodb;
    expect(ms).toBeGreaterThan(0);
    await new Promise((resolve) => setTimeout(resolve, 20));
    // still running would mean still counting
    expect(timing.mongodb.ms).toBe(ms);
  });

  it("labels all kinds of commands with their collection", async () => {
    await collection.countDocuments({ n: 1 });
    await collection.estimatedDocumentCount();
    await collection.updateOne({ n: 1 }, { $set: { n: 1 } });
    await collection.findOneAndUpdate({ n: 1 }, { $set: { n: 1 } });
    await collection.bulkWrite([{ insertOne: { document: { n: -1 } } }]);
    await collection.deleteOne({ n: -1 });
    await collection.createIndex({ n: 1 });
    await client.db("timing").command({ ping: 1 });

    expect(await getCounts("api_mongodb_command_duration_seconds")).toEqual({
      "timing aggregate": 1,
      "timing count": 1,
      "timing update": 1,
      "timing findAndModify": 1,
      "timing insert": 1,
      "timing delete": 1,
      "timing createIndexes": 1,
      "none ping": 1,
    });
  });

  it("puts all leaderboards in one label", async () => {
    const db = client.db("timing");
    await db.collection("leaderboards.english.time.15").findOne();
    await db.collection("leaderboards.german.time.60").findOne();

    expect(await getCounts("api_mongodb_command_duration_seconds")).toEqual({
      "leaderboards find": 2,
    });
  });

  it("names custom redis commands after their script", async () => {
    await getConnection()?.purgeResults(0, "uid", "timing");

    const counts = await getCounts("api_redis_command_duration_seconds");
    expect(counts["purgeResults"]).toBe(1);
  });

  it("leaves out the blocking commands of BullMQ", async () => {
    const connection = getConnection() as ConnectionOptions;
    const queue = new Queue("timing", { connection });
    let worker: Worker | undefined;
    await new Promise<void>((resolve) => {
      worker = new Worker("timing", async () => resolve(), { connection });
      void queue.add("job", {});
    });
    await queue.obliterate({ force: true });

    const counts = await getCounts("api_redis_command_duration_seconds");
    expect(Object.keys(counts)).toContain("evalsha");
    expect(Object.keys(counts).filter((it) => it.startsWith("b"))).toEqual([]);

    await worker?.close(true);
  });
});
