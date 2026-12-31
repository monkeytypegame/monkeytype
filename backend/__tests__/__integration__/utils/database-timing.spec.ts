import { Collection, MongoClient } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
    const { ms: redisMs } = timing.redis;
    expect(ms).toBeGreaterThan(0);
    expect(redisMs).toBeGreaterThan(0);
    await new Promise((resolve) => setTimeout(resolve, 20));
    // still running would mean still counting
    expect(timing.mongodb.ms).toBe(ms);
    expect(timing.redis.ms).toBe(redisMs);
  });

  it("counts custom redis commands", async () => {
    const purge = async (): Promise<unknown> =>
      getConnection()?.purgeResults(0, "uid", "timing");
    // the first call may have to send the script
    await purge();

    expect((await timed(purge)).redis.calls).toBe(1);
  });

  it("leaves out duplicates of the client, BullMQ waits with them", async () => {
    const duplicate = getConnection()?.duplicate();
    const timing = await timed(async () => duplicate?.get("timing"));
    await duplicate?.quit();

    expect(timing.redis.calls).toBe(0);
  });
});
