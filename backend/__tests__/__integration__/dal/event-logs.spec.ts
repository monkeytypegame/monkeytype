import { describe, it, expect, beforeAll } from "vitest";
import { ObjectId } from "mongodb";
import * as EventLogsDal from "../../../src/dal/event-logs";

function entry(
  uid: string,
  wpm: number,
  bytes: number[] = [1, 2, 3],
): EventLogsDal.SavedEventLogEntry {
  return {
    uid,
    slot: "fastest60",
    wpm,
    acc: 97,
    timestamp: 1000,
    resultId: new ObjectId().toHexString(),
    language: "english",
    punctuation: false,
    numbers: false,
    eventLog: new Uint8Array(bytes),
  };
}

async function savedWpm(uid: string): Promise<number | undefined> {
  return (await EventLogsDal.get(uid, "fastest60"))?.wpm;
}

describe("EventLogsDal", () => {
  beforeAll(async () => {
    await EventLogsDal.createIndicies();
  });

  describe("saveIfFaster", () => {
    it("saves the first log", async () => {
      //GIVEN
      const uid = new ObjectId().toHexString();

      //WHEN
      const saved = await EventLogsDal.saveIfFaster(entry(uid, 140, [9, 8]));

      //THEN
      expect(saved).toBe(true);
      const stored = await EventLogsDal.get(uid, "fastest60");
      expect(stored).toMatchObject({ uid, slot: "fastest60", wpm: 140 });
      expect([...(stored?.eventLog.buffer ?? [])]).toEqual([9, 8]);
    });

    it("replaces a slower log", async () => {
      //GIVEN
      const uid = new ObjectId().toHexString();
      await EventLogsDal.saveIfFaster(entry(uid, 140));

      //WHEN
      const saved = await EventLogsDal.saveIfFaster(entry(uid, 141, [7]));

      //THEN
      expect(saved).toBe(true);
      expect(await savedWpm(uid)).toEqual(141);
      expect(
        await EventLogsDal.__testing.getCollection().countDocuments({ uid }),
      ).toEqual(1);
    });

    it("keeps the older saved log on a tie or a slower result", async () => {
      //GIVEN
      const uid = new ObjectId().toHexString();
      const first = entry(uid, 140);
      await EventLogsDal.saveIfFaster(first);

      //WHEN
      const tie = await EventLogsDal.saveIfFaster(entry(uid, 140));
      const slower = await EventLogsDal.saveIfFaster(entry(uid, 139));

      //THEN
      expect(tie).toBe(false);
      expect(slower).toBe(false);
      expect((await EventLogsDal.get(uid, "fastest60"))?.resultId).toEqual(
        first.resultId,
      );
    });

    it("saves only the fastest of concurrent logs", async () => {
      //GIVEN
      const uid = new ObjectId().toHexString();

      //WHEN
      const results = await Promise.all(
        [150, 140, 145, 130].map(
          async (wpm) => await EventLogsDal.saveIfFaster(entry(uid, wpm)),
        ),
      );

      //THEN
      expect(results).toContain(true);
      expect(await savedWpm(uid)).toEqual(150);
    });
  });

  describe("deleteAll", () => {
    it("deletes only the user's logs", async () => {
      //GIVEN
      const uid = new ObjectId().toHexString();
      const decoyUid = new ObjectId().toHexString();
      await EventLogsDal.saveIfFaster(entry(uid, 140));
      await EventLogsDal.saveIfFaster(entry(decoyUid, 140));

      //WHEN
      await EventLogsDal.deleteAll(uid);

      //THEN
      expect(await EventLogsDal.get(uid, "fastest60")).toBeNull();
      expect(await savedWpm(decoyUid)).toEqual(140);
    });
  });
});
