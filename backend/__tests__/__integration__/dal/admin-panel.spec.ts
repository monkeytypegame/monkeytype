import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import * as AdminToolsDal from "../../../src/dal/admin-tools";
import * as EventLogsDal from "../../../src/dal/event-logs";
import * as LogsDal from "../../../src/dal/logs";
import * as ResultDal from "../../../src/dal/result";
import * as ShortLinksDal from "../../../src/dal/short-links";
import * as UserDal from "../../../src/dal/user";
import { DBResult } from "../../../src/utils/result";
import * as UserTestData from "../../__testData__/users";

describe("database access of the admin panel", () => {
  it("should find users by exact and partial values", async () => {
    const prefix = `find${new ObjectId().toHexString().slice(-6)}`;
    const discordId = `1${Date.now()}12345`;
    const a = await UserTestData.createUser({
      name: `${prefix}.a`,
      discordId,
      discordAvatar: "avatar",
      email: `${prefix}@example.com`,
    });
    await UserTestData.createUser({ name: `${prefix}xb` });

    const find = async (value: string, partial: boolean): Promise<string[]> =>
      (partial
        ? await UserDal.findUsersByPartOfName(value)
        : await UserDal.findUsers(["name", "discordId", "uid"], value)
      ).map((it) => it.name);

    expect(await find(`${prefix.toUpperCase()}.A`, false)).toEqual([a.name]);
    expect(await find(prefix, false)).toEqual([]);
    expect(await find(prefix.toUpperCase(), true)).toHaveLength(2);
    expect(await find(a.uid, false)).toEqual([a.name]);
    expect(await find(discordId, false)).toEqual([a.name]);
    // people paste whole ids
    expect(await find(discordId.slice(0, -2), true)).toEqual([]);
    // only when asked for
    expect(await find(`${prefix}@example.com`, false)).toEqual([]);
    expect(
      await UserDal.findUsers(["email"], `${prefix}@example.com`),
    ).toMatchObject([{ uid: a.uid, discordAvatar: "avatar" }]);
    expect(
      await UserDal.findUsersByPartOfEmail(`${prefix.toUpperCase()}@ex`),
    ).toMatchObject([{ uid: a.uid }]);
    // only in the middle of the name, if none starts with it
    expect(await find(`${prefix.slice(1)}.`, true)).toEqual([a.name]);
    // also with the index that it has on prod
    const index = await UserDal.getUsersCollection().createIndex(
      { name: 1 },
      { name: "name_plain" },
    );
    expect(await find(`${prefix.slice(1)}.`, true)).toEqual([a.name]);
    await UserDal.getUsersCollection().dropIndex(index);
    await UserTestData.createUser({ name: `${prefix.slice(1)}.b` });
    expect(await find(`${prefix.slice(1)}.`, true)).toEqual([
      `${prefix.slice(1)}.b`,
    ]);
    // not a pattern
    expect(await find(`${prefix}.`, true)).toEqual([a.name]);
  });

  it("should only delete the given personal best", async () => {
    const pb = (wpm: number): object => ({ wpm, timestamp: wpm });
    const { uid } = await UserTestData.createUser({
      personalBests: { time: { "15": [pb(1), pb(2)] } } as any,
    });
    const remove = async (wpm: number): Promise<boolean> =>
      UserDal.deletePersonalBest(uid, "time", "15", { wpm, timestamp: wpm });
    const stored = async (): Promise<unknown> =>
      (await UserDal.getUser(uid, "")).personalBests.time;

    expect(await remove(3)).toBe(false);
    expect(await remove(1)).toBe(true);
    expect(await stored()).toEqual({ "15": [pb(2)] });
    expect(await remove(2)).toBe(true);
    expect(await stored()).toEqual({});
  });

  it("should compare a result with others in the same mode and language", async () => {
    const uid = new ObjectId().toHexString();
    const add = async (wpm: number, rest = {}): Promise<DBResult> => {
      const result = {
        _id: new ObjectId(),
        uid,
        wpm,
        mode: "time",
        mode2: "60",
        timestamp: wpm,
        ...rest,
      } as DBResult;
      await ResultDal.getResultCollection().insertOne(result);
      return result;
    };
    const result = await add(100);
    await add(90);
    await add(80, { mode2: "15" });
    await add(70, { language: "german" });
    // how old ones are stored
    await add(60, { mode2: 60 });
    await add(50, { language: "english_expanded" });
    const english1k = await add(40, { language: "english_1k" });

    const compared = async (to: DBResult): Promise<number[]> =>
      (await ResultDal.getSimilarResults(uid, to)).map((it) => it.wpm);
    expect(await compared(result)).toEqual([90, 60]);
    expect(await compared(english1k)).toEqual([50]);
  });

  it("should only delete the event log of the given result", async () => {
    const uid = new ObjectId().toHexString();
    const save = async (slot: string, resultId: string): Promise<boolean> =>
      EventLogsDal.saveIfFaster({
        uid,
        slot,
        resultId,
        wpm: 100,
        eventLog: new Uint8Array([1]),
      });
    await save("time15", "a");
    await save("time60", "b");

    await EventLogsDal.deleteByResultId(uid, "a");
    expect(await EventLogsDal.getSlots(uid)).toEqual([
      { slot: "time60", resultId: "b", wpm: 100 },
    ]);
  });

  it("should only get logs close to a time", async () => {
    const uid = new ObjectId().toHexString();
    const minute = 60_000;
    await LogsDal.getLogsCollection().insertMany(
      [0, 5, 60].map((it) => ({
        _id: new ObjectId(),
        uid,
        timestamp: it * minute,
        event: `${it}`,
        message: "",
      })),
    );

    const events = async (around?: number): Promise<string[]> =>
      (await LogsDal.getUserLogs(uid, { offset: 0, around })).map(
        (it) => it.event,
      );
    expect(await events()).toEqual(["60", "5", "0"]);
    expect(await events(0)).toEqual(["5", "0"]);
  });

  it("should keep links for admins", async () => {
    const tool = { name: "monitoring", url: "https://a.com/" };
    await AdminToolsDal.add(tool);
    const [saved] = await AdminToolsDal.getAll();
    expect(saved).toMatchObject(tool);

    const id = saved?._id as string;
    expect(await AdminToolsDal.remove(id)).toEqual(tool);
    expect(await AdminToolsDal.getAll()).toEqual([]);
    await expect(AdminToolsDal.remove(id)).rejects.toThrow("not found");
  });

  it("should not overwrite a short link", async () => {
    const link = { path: "test", target: "https://a.com", serverSide: true };
    // also if two add it at once
    const results = await Promise.allSettled([
      ShortLinksDal.add(link),
      ShortLinksDal.add(link),
    ]);
    expect(results.map((it) => it.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    await expect(
      ShortLinksDal.add({ ...link, target: "https://b.com" }),
    ).rejects.toThrow("already exists");

    expect(await ShortLinksDal.remove("test")).toMatchObject(link);
    expect(await ShortLinksDal.getAll()).toEqual([]);
  });
});
