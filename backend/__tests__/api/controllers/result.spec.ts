import {
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
  afterEach,
  vi,
} from "vitest";
import { setup } from "../../__testData__/controller-test";
import * as Configuration from "../../../src/init/configuration";
import * as ResultDal from "../../../src/dal/result";
import * as UserDal from "../../../src/dal/user";
import * as PublicDal from "../../../src/dal/public";
import * as LogsDal from "../../../src/dal/logs";
import * as EventLogsDal from "../../../src/dal/event-logs";
import * as Anticheat from "../../../src/anticheat/index";
import { ObjectId } from "mongodb";
import { mockAuthenticateWithApeKey } from "../../__testData__/auth";
import { enableRateLimitExpects } from "../../__testData__/rate-limit";
import { DBResult } from "../../../src/utils/result";
import { omit } from "../../../src/utils/misc";
import { CompletedEvent } from "@monkeytype/schemas/results";
import type {
  CompressedEventLog,
  EventLog,
} from "@monkeytype/schemas/event-log";
import { compressEventLog } from "@monkeytype/event-log/compress";

const { mockApp, uid } = setup();
const configuration = Configuration.getCachedConfiguration();
enableRateLimitExpects();

describe("result controller test", () => {
  const addLogMock = vi.spyOn(LogsDal, "addLog");
  const addImportantLogMock = vi.spyOn(LogsDal, "addImportantLog");

  beforeEach(() => {
    addLogMock.mockClear().mockResolvedValue();
    addImportantLogMock.mockClear().mockResolvedValue();
  });

  describe("getResults", () => {
    const resultMock = vi.spyOn(ResultDal, "getResults");

    beforeEach(async () => {
      resultMock.mockResolvedValue([]);
      await enablePremiumFeatures(true);
      vi.spyOn(UserDal, "checkIfUserIsPremium").mockResolvedValue(false);
    });

    afterEach(() => {
      resultMock.mockClear();
    });

    it("should get results", async () => {
      //GIVEN
      const resultOne = givenDbResult(uid);
      const resultTwo = givenDbResult(uid);
      resultMock.mockResolvedValue([resultOne, resultTwo]);

      //WHEN
      const { body } = await mockApp
        .get("/results")
        .set("Authorization", `Bearer ${uid}`)
        .send()
        .expect(200);

      //THEN

      expect(body.message).toEqual("Results retrieved");
      expect(body.data).toEqual([
        { ...resultOne, _id: resultOne._id.toHexString() },
        { ...resultTwo, _id: resultTwo._id.toHexString() },
      ]);
    });
    it("should get results with ape key", async () => {
      //GIVEN
      await acceptApeKeys(true);
      const apeKey = await mockAuthenticateWithApeKey(uid, await configuration);

      //WHEN
      await mockApp
        .get("/results")
        .set("Authorization", `ApeKey ${apeKey}`)
        .send()
        .expect(200);
    });
    it("should get latest 1000 results for regular user", async () => {
      //WHEN
      await mockApp
        .get("/results")
        .set("Authorization", `Bearer ${uid}`)
        .send()
        .expect(200);

      //THEN
      expect(resultMock).toHaveBeenCalledWith(uid, {
        limit: 1000,
        offset: 0,
        onOrAfterTimestamp: NaN,
      });
    });
    it("should get results filter by onOrAfterTimestamp", async () => {
      //GIVEN
      const now = Date.now();
      //WHEN
      await mockApp
        .get("/results")
        .query({ onOrAfterTimestamp: now })
        .set("Authorization", `Bearer ${uid}`)
        .send()
        .expect(200);

      //THEN

      expect(resultMock).toHaveBeenCalledWith(uid, {
        limit: 1000,
        offset: 0,
        onOrAfterTimestamp: now,
      });
    });
    it("should get with limit and offset", async () => {
      //WHEN
      await mockApp
        .get("/results")
        .query({ limit: 250, offset: 500 })
        .set("Authorization", `Bearer ${uid}`)
        .send()
        .expect(200);

      //THEN
      expect(resultMock).toHaveBeenCalledWith(uid, {
        limit: 250,
        offset: 500,
        onOrAfterTimestamp: NaN,
      });
    });
    it("should fail exceeding max limit for regular user", async () => {
      //WHEN
      const { body } = await mockApp
        .get("/results")
        .query({ limit: 100, offset: 1000 })
        .set("Authorization", `Bearer ${uid}`)
        .send()
        .expect(422);

      //THEN
      expect(body.message).toEqual(
        `Max results limit of ${
          (await configuration).results.limits.regularUser
        } exceeded.`,
      );
    });
    it("should get with higher max limit for premium user", async () => {
      //GIVEN
      vi.spyOn(UserDal, "checkIfUserIsPremium").mockResolvedValue(true);

      //WHEN
      await mockApp
        .get("/results")
        .query({ limit: 800, offset: 600 })
        .set("Authorization", `Bearer ${uid}`)
        .send()
        .expect(200);

      //THEN

      expect(resultMock).toHaveBeenCalledWith(uid, {
        limit: 800,
        offset: 600,
        onOrAfterTimestamp: NaN,
      });
    });
    it("should get results if offset/limit is partly outside the max limit", async () => {
      //WHEN
      await mockApp
        .get("/results")
        .query({ limit: 20, offset: 990 })
        .set("Authorization", `Bearer ${uid}`)
        .send()
        .expect(200);

      //THEN

      expect(resultMock).toHaveBeenCalledWith(uid, {
        limit: 10, //limit is reduced to stay within max limit
        offset: 990,
        onOrAfterTimestamp: NaN,
      });
    });
    it("should fail exceeding 1k limit", async () => {
      //GIVEN
      vi.spyOn(UserDal, "checkIfUserIsPremium").mockResolvedValue(false);

      //WHEN
      const { body } = await mockApp
        .get("/results")
        .query({ limit: 2000 })
        .set("Authorization", `Bearer ${uid}`)
        .send()
        .expect(422);

      //THEN
      expect(body).toEqual({
        message: "Invalid query schema",
        validationErrors: ['"limit" Number must be less than or equal to 1000'],
      });
    });
    it("should fail exceeding maxlimit for premium user", async () => {
      //GIVEN
      vi.spyOn(UserDal, "checkIfUserIsPremium").mockResolvedValue(true);

      //WHEN
      const { body } = await mockApp
        .get("/results")
        .query({ limit: 1000, offset: 25000 })
        .set("Authorization", `Bearer ${uid}`)
        .send()
        .expect(422);
      //THEN
      expect(body.message).toEqual(
        `Max results limit of ${
          (await configuration).results.limits.premiumUser
        } exceeded.`,
      );
    });
    it("should get results within regular limits for premium users even if premium is globally disabled", async () => {
      //GIVEN
      vi.spyOn(UserDal, "checkIfUserIsPremium").mockResolvedValue(true);
      await enablePremiumFeatures(false);

      //WHEN
      await mockApp
        .get("/results")
        .query({ limit: 100, offset: 900 })
        .set("Authorization", `Bearer ${uid}`)
        .send()
        .expect(200);

      //THEN
      expect(resultMock).toHaveBeenCalledWith(uid, {
        limit: 100,
        offset: 900,
        onOrAfterTimestamp: NaN,
      });
    });
    it("should fail exceeding max limit for premium user if premium is globally disabled", async () => {
      //GIVEN
      vi.spyOn(UserDal, "checkIfUserIsPremium").mockResolvedValue(true);
      await enablePremiumFeatures(false);

      //WHEN
      const { body } = await mockApp
        .get("/results")
        .query({ limit: 200, offset: 900 })
        .set("Authorization", `Bearer ${uid}`)
        .send()
        .expect(503);

      //THEN
      expect(body.message).toEqual("Premium feature disabled.");
    });
    it("should get results with regular limit as default for premium users if premium is globally disabled", async () => {
      //GIVEN
      vi.spyOn(UserDal, "checkIfUserIsPremium").mockResolvedValue(true);
      await enablePremiumFeatures(false);

      //WHEN
      await mockApp
        .get("/results")
        .set("Authorization", `Bearer ${uid}`)
        .send()
        .expect(200);

      //THEN
      expect(resultMock).toHaveBeenCalledWith(uid, {
        limit: 1000, //the default limit for regular users
        offset: 0,
        onOrAfterTimestamp: NaN,
      });
    });
    it("should fail with unknown query parameters", async () => {
      //WHEN
      const { body } = await mockApp
        .get("/results")
        .query({ extra: "value" })
        .set("Authorization", `Bearer ${uid}`)
        .send()
        .expect(422);

      //THEN
      expect(body).toEqual({
        message: "Invalid query schema",
        validationErrors: ["Unrecognized key(s) in object: 'extra'"],
      });
    });
    it("should be rate limited", async () => {
      await expect(
        mockApp.get("/results").set("Authorization", `Bearer ${uid}`),
      ).toBeRateLimited({ max: 60, windowMs: 60 * 60 * 1000 });
    });
    it("should be rate limited for ape keys", async () => {
      //GIVEN
      await acceptApeKeys(true);
      const apeKey = await mockAuthenticateWithApeKey(uid, await configuration);

      //WHEN
      await expect(
        mockApp.get("/results").set("Authorization", `ApeKey ${apeKey}`),
      ).toBeRateLimited({ max: 30, windowMs: 24 * 60 * 60 * 1000 });
    });
  });
  describe("getResultById", () => {
    const getResultMock = vi.spyOn(ResultDal, "getResult");

    afterEach(() => {
      getResultMock.mockClear();
    });

    it("should get result", async () => {
      //GIVEN
      const result = givenDbResult(uid);
      getResultMock.mockResolvedValue(result);

      //WHEN
      const { body } = await mockApp
        .get(`/results/id/${result._id}`)
        .set("Authorization", `Bearer ${uid}`)
        .send()
        .expect(200);

      //THEN
      expect(body.message).toEqual("Result retrieved");
      expect(body.data).toEqual({ ...result, _id: result._id.toHexString() });
    });
    it("should get last result with ape key", async () => {
      //GIVEN
      await acceptApeKeys(true);
      const apeKey = await mockAuthenticateWithApeKey(uid, await configuration);
      const result = givenDbResult(uid);
      getResultMock.mockResolvedValue(result);

      //WHEN
      await mockApp
        .get(`/results/id/${result._id}`)
        .set("Authorization", `ApeKey ${apeKey}`)
        .send()
        .expect(200);
    });
    it("should rate limit get  result with ape key", async () => {
      //GIVEN
      const result = givenDbResult(uid, {
        charStats: undefined,
        incorrectChars: 5,
        correctChars: 12,
      });
      getResultMock.mockResolvedValue(result);
      await acceptApeKeys(true);
      const apeKey = await mockAuthenticateWithApeKey(uid, await configuration);

      //WHEN
      await expect(
        mockApp
          .get(`/results/id/${result._id}`)
          .set("Authorization", `ApeKey ${apeKey}`),
      ).toBeRateLimited({ max: 60, windowMs: 60 * 60 * 1000 });
    });
  });
  describe("getLastResult", () => {
    const getLastResultMock = vi.spyOn(ResultDal, "getLastResult");

    afterEach(() => {
      getLastResultMock.mockClear();
    });

    it("should get last result", async () => {
      //GIVEN
      const result = givenDbResult(uid);
      getLastResultMock.mockResolvedValue(result);

      //WHEN
      const { body } = await mockApp
        .get("/results/last")
        .set("Authorization", `Bearer ${uid}`)
        .send()
        .expect(200);

      //THEN
      expect(body.message).toEqual("Result retrieved");
      expect(body.data).toEqual({ ...result, _id: result._id.toHexString() });
    });
    it("should get last result with ape key", async () => {
      //GIVEN
      await acceptApeKeys(true);
      const apeKey = await mockAuthenticateWithApeKey(uid, await configuration);
      const result = givenDbResult(uid);
      getLastResultMock.mockResolvedValue(result);

      //WHEN
      await mockApp
        .get("/results/last")
        .set("Authorization", `ApeKey ${apeKey}`)
        .send()
        .expect(200);
    });
    it("should rate limit get last result with ape key", async () => {
      //GIVEN
      const result = givenDbResult(uid, {
        charStats: undefined,
        incorrectChars: 5,
        correctChars: 12,
      });
      getLastResultMock.mockResolvedValue(result);
      await acceptApeKeys(true);
      const apeKey = await mockAuthenticateWithApeKey(uid, await configuration);

      //WHEN
      await expect(
        mockApp.get("/results/last").set("Authorization", `ApeKey ${apeKey}`),
      ).toBeRateLimited({ max: 30, windowMs: 60 * 1000 }); //should use defaultApeRateLimit
    });
  });
  describe("updateTags", () => {
    const getResultMock = vi.spyOn(ResultDal, "getResult");
    const updateTagsMock = vi.spyOn(ResultDal, "updateTags");
    const getUserPartialMock = vi.spyOn(UserDal, "getPartialUser");
    const checkIfTagPbMock = vi.spyOn(UserDal, "checkIfTagPb");

    afterEach(() => {
      [
        getResultMock,
        updateTagsMock,
        getUserPartialMock,
        checkIfTagPbMock,
      ].forEach((it) => it.mockClear());
    });

    it("should update tags", async () => {
      //GIVEN
      const result = givenDbResult(uid);
      const resultIdString = result._id.toHexString();
      const tagIds = [
        new ObjectId().toHexString(),
        new ObjectId().toHexString(),
      ];
      const partialUser = { tags: [] };
      getResultMock.mockResolvedValue(result);
      updateTagsMock.mockResolvedValue({} as any);
      getUserPartialMock.mockResolvedValue(partialUser as any);
      checkIfTagPbMock.mockResolvedValue([]);

      //WHEN
      const { body } = await mockApp
        .patch("/results/tags")
        .set("Authorization", `Bearer ${uid}`)
        .send({ resultId: resultIdString, tagIds })
        .expect(200);

      //THEN
      expect(body.message).toEqual("Result tags updated");
      expect(body.data).toEqual({
        tagPbs: [],
      });

      expect(updateTagsMock).toHaveBeenCalledWith(uid, resultIdString, tagIds);
      expect(getResultMock).toHaveBeenCalledWith(uid, resultIdString);
      expect(getUserPartialMock).toHaveBeenCalledWith(uid, "update tags", [
        "tags",
      ]);
      expect(checkIfTagPbMock).toHaveBeenCalledWith(uid, partialUser, result);
    });
    it("should apply defaults on missing data", async () => {
      //GIVEN
      const result = givenDbResult(uid);
      const partialResult = omit(result, [
        "difficulty",
        "language",
        "funbox",
        "lazyMode",
        "punctuation",
        "numbers",
      ]);

      const resultIdString = result._id.toHexString();
      const tagIds = [
        new ObjectId().toHexString(),
        new ObjectId().toHexString(),
      ];
      const partialUser = { tags: [] };
      getResultMock.mockResolvedValue(partialResult);
      updateTagsMock.mockResolvedValue({} as any);
      getUserPartialMock.mockResolvedValue(partialUser as any);
      checkIfTagPbMock.mockResolvedValue([]);

      //WHEN
      const { body } = await mockApp
        .patch("/results/tags")
        .set("Authorization", `Bearer ${uid}`)
        .send({ resultId: resultIdString, tagIds })
        .expect(200);

      //THEN
      expect(body.message).toEqual("Result tags updated");
      expect(body.data).toEqual({
        tagPbs: [],
      });

      expect(updateTagsMock).toHaveBeenCalledWith(uid, resultIdString, tagIds);
      expect(getResultMock).toHaveBeenCalledWith(uid, resultIdString);
      expect(getUserPartialMock).toHaveBeenCalledWith(uid, "update tags", [
        "tags",
      ]);
      expect(checkIfTagPbMock).toHaveBeenCalledWith(uid, partialUser, {
        ...result,
        difficulty: "normal",
        language: "english",
        funbox: [],
        lazyMode: false,
        punctuation: false,
        numbers: false,
      });
    });
    it("should fail with missing mandatory properties", async () => {
      //GIVEN

      //WHEN
      const { body } = await mockApp
        .patch("/results/tags")
        .set("Authorization", `Bearer ${uid}`)
        .send({})
        .expect(422);

      //THEN
      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: ['"tagIds" Required', '"resultId" Required'],
      });
    });
    it("should fail with unknown properties", async () => {
      //GIVEN

      //WHEN
      const { body } = await mockApp
        .patch("/results/tags")
        .set("Authorization", `Bearer ${uid}`)
        .send({ extra: "value" })
        .expect(422);

      //THEN
      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: [
          '"tagIds" Required',
          '"resultId" Required',
          "Unrecognized key(s) in object: 'extra'",
        ],
      });
    });
  });
  describe("updateTagsBatch", () => {
    const updateTagsBatchMock = vi.spyOn(ResultDal, "updateTagsBatch");
    const getResultsByIdsMock = vi.spyOn(ResultDal, "getResultsByIds");
    const getUserPartialMock = vi.spyOn(UserDal, "getPartialUser");
    const checkIfTagPbMock = vi.spyOn(UserDal, "checkIfTagPb");

    afterEach(() => {
      [
        updateTagsBatchMock,
        getResultsByIdsMock,
        getUserPartialMock,
        checkIfTagPbMock,
      ].forEach((it) => it.mockReset());
    });

    it("should add and remove tags and check tag pbs", async () => {
      //GIVEN
      const first = givenDbResult(uid);
      const second = givenDbResult(uid);
      const resultIds = [first._id.toHexString(), second._id.toHexString()];
      const addTagIds = [new ObjectId().toHexString()];
      const removeTagIds = [new ObjectId().toHexString()];
      const partialUser = { tags: [] };
      updateTagsBatchMock.mockResolvedValue({} as any);
      getResultsByIdsMock.mockResolvedValue([first, second]);
      getUserPartialMock.mockResolvedValue(partialUser as any);
      checkIfTagPbMock
        .mockResolvedValueOnce([addTagIds[0] as string])
        .mockResolvedValueOnce([addTagIds[0] as string]);

      //WHEN
      const { body } = await mockApp
        .patch("/results/tags/batch")
        .set("Authorization", `Bearer ${uid}`)
        .send({ resultIds, addTagIds, removeTagIds })
        .expect(200);

      //THEN
      expect(body.message).toEqual("Result tags updated");
      expect(body.data).toEqual({ tagPbs: addTagIds });
      expect(updateTagsBatchMock).toHaveBeenCalledWith(
        uid,
        resultIds,
        addTagIds,
        removeTagIds,
      );
      expect(getResultsByIdsMock).toHaveBeenCalledWith(uid, resultIds);
      expect(checkIfTagPbMock).toHaveBeenCalledTimes(2);
      expect(checkIfTagPbMock).toHaveBeenCalledWith(uid, partialUser, first);
      expect(checkIfTagPbMock).toHaveBeenCalledWith(uid, partialUser, second);
    });

    it("should apply defaults on missing data", async () => {
      //GIVEN
      const result = givenDbResult(uid);
      const partialResult = omit(result, [
        "difficulty",
        "language",
        "funbox",
        "lazyMode",
        "punctuation",
        "numbers",
      ]);
      updateTagsBatchMock.mockResolvedValue({} as any);
      getResultsByIdsMock.mockResolvedValue([partialResult]);
      getUserPartialMock.mockResolvedValue({ tags: [] } as any);
      checkIfTagPbMock.mockResolvedValue([]);

      //WHEN
      await mockApp
        .patch("/results/tags/batch")
        .set("Authorization", `Bearer ${uid}`)
        .send({
          resultIds: [result._id.toHexString()],
          addTagIds: [new ObjectId().toHexString()],
          removeTagIds: [],
        })
        .expect(200);

      //THEN
      expect(checkIfTagPbMock).toHaveBeenCalledWith(uid, expect.anything(), {
        ...result,
        difficulty: "normal",
        language: "english",
        funbox: [],
        lazyMode: false,
        punctuation: false,
        numbers: false,
      });
    });

    it("should skip the tag pb check when only removing tags", async () => {
      //GIVEN
      updateTagsBatchMock.mockResolvedValue({} as any);

      //WHEN
      const { body } = await mockApp
        .patch("/results/tags/batch")
        .set("Authorization", `Bearer ${uid}`)
        .send({
          resultIds: [new ObjectId().toHexString()],
          addTagIds: [],
          removeTagIds: [new ObjectId().toHexString()],
        })
        .expect(200);

      //THEN
      expect(body.data).toEqual({ tagPbs: [] });
      expect(updateTagsBatchMock).toHaveBeenCalled();
      expect(getResultsByIdsMock).not.toHaveBeenCalled();
      expect(getUserPartialMock).not.toHaveBeenCalled();
      expect(checkIfTagPbMock).not.toHaveBeenCalled();
    });

    it("should fail if a tag is both added and removed", async () => {
      //GIVEN
      const tagId = new ObjectId().toHexString();

      //WHEN
      const { body } = await mockApp
        .patch("/results/tags/batch")
        .set("Authorization", `Bearer ${uid}`)
        .send({
          resultIds: [new ObjectId().toHexString()],
          addTagIds: [tagId],
          removeTagIds: [tagId],
        })
        .expect(422);

      //THEN
      expect(body.message).toEqual(
        "A tag can't be added and removed at the same time",
      );
      expect(updateTagsBatchMock).not.toHaveBeenCalled();
    });

    it("should fail with no result ids", async () => {
      //WHEN
      const { body } = await mockApp
        .patch("/results/tags/batch")
        .set("Authorization", `Bearer ${uid}`)
        .send({ resultIds: [], addTagIds: [], removeTagIds: [] })
        .expect(422);

      //THEN
      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: [
          '"resultIds" Array must contain at least 1 element(s)',
        ],
      });
    });

    it("should fail with more than 100 result ids", async () => {
      //WHEN
      const { body } = await mockApp
        .patch("/results/tags/batch")
        .set("Authorization", `Bearer ${uid}`)
        .send({
          resultIds: Array.from({ length: 101 }, () =>
            new ObjectId().toHexString(),
          ),
          addTagIds: [],
          removeTagIds: [],
        })
        .expect(422);

      //THEN
      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: [
          '"resultIds" Array must contain at most 100 element(s)',
        ],
      });
    });

    it("should fail with missing mandatory properties and unknown properties", async () => {
      //WHEN
      const { body } = await mockApp
        .patch("/results/tags/batch")
        .set("Authorization", `Bearer ${uid}`)
        .send({ extra: "value" })
        .expect(422);

      //THEN
      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: [
          '"resultIds" Required',
          '"addTagIds" Required',
          '"removeTagIds" Required',
          "Unrecognized key(s) in object: 'extra'",
        ],
      });
    });
  });
  describe("addResult", () => {
    //TODO improve test coverage for addResult
    const insertedId = new ObjectId();
    const userGetMock = vi.spyOn(UserDal, "getUser");
    const userUpdateStreakMock = vi.spyOn(UserDal, "updateStreak");
    const userCheckIfTagPbMock = vi.spyOn(UserDal, "checkIfTagPb");
    const userCheckIfPbMock = vi.spyOn(UserDal, "checkIfPb");
    const userIncrementXpMock = vi.spyOn(UserDal, "incrementXp");
    const userUpdateTypingStatsMock = vi.spyOn(UserDal, "updateTypingStats");
    const resultAddMock = vi.spyOn(ResultDal, "addResult");
    const resultGetLastTimestampMock = vi.spyOn(
      ResultDal,
      "getLastResultTimestamp",
    );
    const publicUpdateStatsMock = vi.spyOn(PublicDal, "updateStats");

    beforeEach(async () => {
      await enableResultsSaving(true);
      await enableUsersXpGain(true);

      [
        userGetMock,
        userUpdateStreakMock,
        userCheckIfTagPbMock,
        userCheckIfPbMock,
        userIncrementXpMock,
        userUpdateTypingStatsMock,
        resultAddMock,
        resultGetLastTimestampMock,
        publicUpdateStatsMock,
      ].forEach((it) => it.mockClear());

      userGetMock.mockResolvedValue({ name: "bob" } as any);
      userUpdateStreakMock.mockResolvedValue(0);
      userCheckIfTagPbMock.mockResolvedValue([]);
      userCheckIfPbMock.mockResolvedValue(true);
      resultAddMock.mockResolvedValue({ insertedId });
      //a prior result exists so incomplete-test time is credited (not zeroed)
      resultGetLastTimestampMock.mockResolvedValue(0);
      userIncrementXpMock.mockResolvedValue();
    });

    it("should add result", async () => {
      //GIVEN

      const completedEvent = buildCompletedEvent({
        funbox: ["58008", "read_ahead_hard"],
      });
      //WHEN
      const { body } = await mockApp
        .post("/results")
        .set("Authorization", `Bearer ${uid}`)
        .send({
          result: completedEvent,
        })
        .expect(200);

      expect(body.message).toEqual("Result saved");
      expect(body.data).toEqual({
        isPb: true,
        tagPbs: [],
        xp: 0,
        dailyXpBonus: false,
        xpBreakdown: {
          configMultiplier: 0,
          accPenalty: 28,
          base: 20,
          incomplete: 5,
          funbox: 80,
          daily: 0,
        },
        streak: 0,
        insertedId: insertedId.toHexString(),
      });

      expect(resultAddMock).toHaveBeenCalledWith(
        uid,
        expect.objectContaining({
          acc: 86,
          afkDuration: 5,
          charStats: [100, 2, 3, 5],
          chartData: {
            err: [0, 2, 0],
            burst: [50, 55, 56],
            wpm: [1, 2, 3],
          },
          consistency: 23.5,
          incompleteTestSeconds: 2,
          isPb: true,
          keyConsistency: 12,
          mode: "time",
          mode2: "15",
          name: "bob",
          rawWpm: 99,
          restartCount: 4,
          tags: ["tagOneId", "tagTwoId"],
          testDuration: 15.1,
          uid: uid,
          wpm: 80,
        }),
      );

      expect(resultAddMock.mock.calls[0]?.[1]).not.toHaveProperty(
        "keySpacingStats",
      );
      expect(resultAddMock.mock.calls[0]?.[1]).not.toHaveProperty(
        "keyDurationStats",
      );

      expect(publicUpdateStatsMock).toHaveBeenCalledWith(
        4,
        15.1 + 2 - 5, //duration + incompleteTestSeconds-afk
      );
      expect(userIncrementXpMock).toHaveBeenCalledWith(uid, 0);
      expect(userUpdateTypingStatsMock).toHaveBeenCalledWith(
        uid,
        4,
        15.1 + 2 - 5, //duration + incompleteTestSeconds-afk
      );
    });
    it("should add first result finished before signup within the grace", async () => {
      //GIVEN
      resultGetLastTimestampMock.mockRejectedValue(
        new Error("No results found"),
      );
      userGetMock.mockResolvedValue({
        name: "bob",
        addedAt: Date.now(),
      } as any);

      //WHEN
      await mockApp
        .post("/results")
        .set("Authorization", `Bearer ${uid}`)
        .send({ result: buildCompletedEvent({ testDuration: 9 * 60 }) })
        .expect(200);
    });
    it("should validate a first result before its incomplete tests are dropped", async () => {
      //GIVEN
      resultGetLastTimestampMock.mockRejectedValue(
        new Error("No results found"),
      );
      userGetMock.mockResolvedValue({
        name: "bob",
        addedAt: Date.now(),
      } as any);
      const implementedMock = vi
        .spyOn(Anticheat, "implemented")
        .mockReturnValue(true);
      // a copy: the controller changes the result after validating it
      let validated: CompletedEvent | undefined;
      const validateResultMock = vi
        .spyOn(Anticheat, "validateResult")
        .mockImplementation((result) => {
          validated = structuredClone(result);
          return { pass: true, logs: [] };
        });

      //WHEN
      await mockApp
        .post("/results")
        .set("Authorization", `Bearer ${uid}`)
        .send({ result: buildCompletedEvent() })
        .expect(200);

      //THEN
      // incompleteTests has to still match restartCount
      expect(validated).toEqual(
        expect.objectContaining({
          restartCount: 4,
          incompleteTests: [{ acc: 75, seconds: 10 }],
        }),
      );
      implementedMock.mockReset();
      validateResultMock.mockReset();
    });
    it("should fail first result longer than account age plus grace", async () => {
      //GIVEN
      resultGetLastTimestampMock.mockRejectedValue(
        new Error("No results found"),
      );
      userGetMock.mockResolvedValue({
        name: "bob",
        addedAt: Date.now(),
      } as any);

      //WHEN
      const { body } = await mockApp
        .post("/results")
        .set("Authorization", `Bearer ${uid}`)
        .send({ result: buildCompletedEvent({ testDuration: 11 * 60 }) })
        .expect(462);

      //THEN
      expect(body.message).toEqual("Invalid result spacing");
      expect(resultAddMock).not.toHaveBeenCalled();
    });
    it("should fail if result saving is disabled", async () => {
      //GIVEN
      await enableResultsSaving(false);

      //WHEN
      const { body } = await mockApp
        .post("/results")
        .set("Authorization", `Bearer ${uid}`)
        .send({})
        .expect(503);

      //THEN
      expect(body.message).toEqual("Results are not being saved at this time.");
    });
    it("should fail without mandatory properties", async () => {
      //GIVEN

      //WHEN
      const { body } = await mockApp
        .post("/results")
        .set("Authorization", `Bearer ${uid}`)
        .send({})
        .expect(422);

      //THEN
      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: ['"result" Required'],
      });
    });
    it("should fail with unknown properties", async () => {
      //GIVEN

      //WHEN
      const { body } = await mockApp
        .post("/results")
        .set("Authorization", `Bearer ${uid}`)
        .send({
          result: buildCompletedEvent({
            extra2: "value",
          } as any),
          extra: "value",
        })
        .expect(422);

      //THEN
      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: [
          `"result" Unrecognized key(s) in object: 'extra2'`,
          "Unrecognized key(s) in object: 'extra'",
        ],
      });
    });

    it("should fail with out of range durations and char stats", async () => {
      //WHEN
      const { body } = await mockApp
        .post("/results")
        .set("Authorization", `Bearer ${uid}`)
        .send({
          result: buildCompletedEvent({
            mode2: "604801",
            testDuration: 604801,
            charStats: [527272232241202700, 0, 0, 0],
            chartData: "toolong",
          }),
        })
        .expect(422);

      //THEN
      expect(body.validationErrors).toEqual([
        `"result.charStats.0" Number must be less than or equal to 9007199254740991`,
        `"result.testDuration" Number must be less than or equal to 604800`,
        `"result.mode2" Time mode can't exceed 604800 seconds`,
      ]);
    });

    it("should fail with time mode2 over the max duration", async () => {
      //WHEN
      const { body } = await mockApp
        .post("/results")
        .set("Authorization", `Bearer ${uid}`)
        .send({
          result: buildCompletedEvent({
            mode2: "23434321432942344",
            testDuration: 600,
            chartData: "toolong",
          }),
        })
        .expect(422);

      //THEN
      expect(body.validationErrors).toEqual([
        `"result.mode2" Time mode can't exceed 604800 seconds`,
      ]);
    });

    it("should fail with toolong data on short tests", async () => {
      //WHEN
      const { body } = await mockApp
        .post("/results")
        .set("Authorization", `Bearer ${uid}`)
        .send({
          result: buildCompletedEvent({
            testDuration: 122,
            chartData: "toolong",
          }),
        })
        .expect(422);

      //THEN
      expect(body.validationErrors).toEqual([
        `"result.chartData" Only allowed for tests longer than 122 seconds`,
      ]);
    });

    it("should fail wit duplicate funboxes", async () => {
      //GIVEN

      //WHEN
      const { body } = await mockApp
        .post("/results")
        .set("Authorization", `Bearer ${uid}`)
        .send({
          result: buildCompletedEvent({
            funbox: ["58008", "58008"],
          }),
        })
        .expect(400);

      //THEN
      expect(body.message).toEqual("Duplicate funboxes");
    });

    describe("saved event log", () => {
      const saveIfFasterMock = vi.spyOn(EventLogsDal, "saveIfFaster");
      const implementedMock = vi.spyOn(Anticheat, "implemented");
      const validateResultMock = vi.spyOn(Anticheat, "validateResult");
      const incrementBananasMock = vi.spyOn(UserDal, "incrementBananas");
      let eventLog: CompressedEventLog;
      let eventLogBytes: Buffer;
      beforeAll(async () => {
        eventLog = await compressEventLog(givenEventLog());
        eventLogBytes = Buffer.from(eventLog, "base64");
      });
      const qualifying = (result?: Partial<CompletedEvent>): CompletedEvent =>
        buildCompletedEvent({
          mode2: "60",
          testDuration: 60,
          wpm: 140,
          ...result,
        });

      beforeEach(async () => {
        saveIfFasterMock.mockClear().mockResolvedValue(true);
        implementedMock.mockClear().mockReturnValue(true);
        validateResultMock
          .mockClear()
          .mockReturnValue({ pass: true, logs: [] });
        incrementBananasMock.mockClear().mockResolvedValue();
        await enableSavedEventLog(true);
        // verified: the bot check doesn't need the log
        userGetMock.mockResolvedValue({
          uid,
          name: "bob",
          verified: true,
        } as any);
      });
      afterEach(() => {
        implementedMock.mockReset();
      });

      it("saves a qualifying result's log", async () => {
        //WHEN
        await mockApp
          .post("/results")
          .set("Authorization", `Bearer ${uid}`)
          .send({ result: qualifying(), eventLog })
          .expect(200);

        //THEN
        expect(validateResultMock).toHaveBeenCalledWith(
          expect.objectContaining({ wpm: 140 }),
          expect.objectContaining({
            eventLog: givenEventLog(),
            lbOptOut: false,
          }),
        );
        expect(saveIfFasterMock).toHaveBeenCalledWith({
          uid,
          slot: "time60",
          wpm: 140,
          resultId: insertedId.toHexString(),
          eventLog: eventLogBytes,
        });
      });

      it("saves the log in the first matching key's slot", async () => {
        //GIVEN
        await enableSavedEventLog(true, true, [
          "time15",
          "englishtime60",
          "time60",
        ]);

        //WHEN
        await mockApp
          .post("/results")
          .set("Authorization", `Bearer ${uid}`)
          .send({ result: qualifying(), eventLog })
          .expect(200);

        //THEN
        expect(saveIfFasterMock).toHaveBeenCalledOnce();
        expect(saveIfFasterMock).toHaveBeenCalledWith(
          expect.objectContaining({ slot: "englishtime60" }),
        );
      });

      it("ignores a result matching no key", async () => {
        //GIVEN
        await enableSavedEventLog(true, true, ["germantime60"]);

        //WHEN
        await mockApp
          .post("/results")
          .set("Authorization", `Bearer ${uid}`)
          .send({ result: qualifying(), eventLog })
          .expect(200);

        //THEN
        expect(validateResultMock).not.toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({ eventLog: expect.anything() }),
        );
        expect(saveIfFasterMock).not.toHaveBeenCalled();
      });

      it("rejects an event log that isn't compressed", async () => {
        //WHEN
        const { body } = await mockApp
          .post("/results")
          .set("Authorization", `Bearer ${uid}`)
          .send({
            result: qualifying(),
            eventLog: Buffer.from([0x1f, 0x8b]).toString("base64"),
          })
          .expect(422);

        //THEN
        expect(body.message).toEqual("Invalid request data schema");
        expect(saveIfFasterMock).not.toHaveBeenCalled();
      });

      it("rejects an event log that can't be read", async () => {
        //GIVEN
        // the MTEVENTLOG// marker bytes, then broken gzip bytes
        const broken = Buffer.from([
          ...[0x31, 0x31, 0x15, 0x10, 0xd4, 0xcb, 0x38, 0x6f, 0xff],
          ...[0x1f, 0x8b, 1, 2, 3],
        ]).toString("base64");

        //WHEN
        const { body } = await mockApp
          .post("/results")
          .set("Authorization", `Bearer ${uid}`)
          .send({ result: qualifying(), eventLog: broken })
          .expect(463);

        //THEN
        expect(body.message).toEqual("Event log invalid");
        expect(addLogMock).toHaveBeenCalledWith(
          "result_validation_error_event_log",
          expect.any(String),
          uid,
        );
        expect(validateResultMock).not.toHaveBeenCalled();
        expect(resultAddMock).not.toHaveBeenCalled();
      });

      it("writes the event log check's logs, also when it rejects", async () => {
        //GIVEN
        validateResultMock.mockReturnValue({
          pass: false,
          logs: [
            { event: "event_log_check", message: "slow" },
            {
              event: "event_log_reject",
              message: { why: "x" },
              important: true,
            },
          ],
        });

        //WHEN
        await mockApp
          .post("/results")
          .set("Authorization", `Bearer ${uid}`)
          .send({ result: qualifying(), eventLog })
          .expect(463);

        //THEN
        expect(addLogMock).toHaveBeenCalledWith("event_log_check", "slow", uid);
        expect(addImportantLogMock).toHaveBeenCalledWith(
          "event_log_reject",
          { why: "x" },
          uid,
        );
      });

      it("rejects a qualifying result without a log", async () => {
        //WHEN
        const { body } = await mockApp
          .post("/results")
          .set("Authorization", `Bearer ${uid}`)
          .send({ result: qualifying() })
          .expect(464);

        //THEN
        expect(body.message).toEqual("Event log required");
        expect(resultAddMock).not.toHaveBeenCalled();
      });

      it("saves a result without a log while logs aren't required", async () => {
        //GIVEN
        await enableSavedEventLog(true, false);

        //WHEN
        await mockApp
          .post("/results")
          .set("Authorization", `Bearer ${uid}`)
          .send({ result: qualifying() })
          .expect(200);

        //THEN
        expect(resultAddMock).toHaveBeenCalled();
        expect(validateResultMock).not.toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({ eventLog: expect.anything() }),
        );
        expect(saveIfFasterMock).not.toHaveBeenCalled();
      });

      it("still validates and saves a sent log while logs aren't required", async () => {
        //GIVEN
        await enableSavedEventLog(true, false);
        validateResultMock.mockReturnValue({ pass: false, logs: [] });

        //WHEN
        await mockApp
          .post("/results")
          .set("Authorization", `Bearer ${uid}`)
          .send({ result: qualifying(), eventLog })
          .expect(463);
        validateResultMock.mockReturnValue({ pass: true, logs: [] });
        await mockApp
          .post("/results")
          .set("Authorization", `Bearer ${uid}`)
          .send({ result: qualifying(), eventLog })
          .expect(200);

        //THEN
        expect(saveIfFasterMock).toHaveBeenCalledTimes(1);
      });

      it("rejects an invalid log before any write", async () => {
        //GIVEN
        validateResultMock.mockReturnValue({ pass: false, logs: [] });
        const updateLastHashesMock = vi.spyOn(UserDal, "updateLastHashes");
        updateLastHashesMock.mockClear();

        //WHEN
        const { body } = await mockApp
          .post("/results")
          .set("Authorization", `Bearer ${uid}`)
          .send({ result: qualifying(), eventLog })
          .expect(463);

        //THEN
        expect(body.message).toEqual("Result data doesn't make sense");
        expect(resultAddMock).not.toHaveBeenCalled();
        expect(updateLastHashesMock).not.toHaveBeenCalled();
        expect(saveIfFasterMock).not.toHaveBeenCalled();
        expect(userIncrementXpMock).not.toHaveBeenCalled();
      });

      it.each<[string, Partial<CompletedEvent>]>([
        ["below the minimum speed", { wpm: 129 }],
        ["not time 60", { mode2: "15", testDuration: 15 }],
        ["not pb eligible", { funbox: ["nospace"] }],
      ])(
        "neither requires nor saves the log of a result %s",
        async (_name, result) => {
          //WHEN
          await mockApp
            .post("/results")
            .set("Authorization", `Bearer ${uid}`)
            .send({ result: qualifying(result), eventLog })
            .expect(200);
          await mockApp
            .post("/results")
            .set("Authorization", `Bearer ${uid}`)
            .send({ result: qualifying(result) })
            .expect(200);

          //THEN
          expect(validateResultMock).not.toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ eventLog: expect.anything() }),
          );
          expect(saveIfFasterMock).not.toHaveBeenCalled();
        },
      );

      it("neither requires nor saves a log when disabled", async () => {
        //GIVEN
        await enableSavedEventLog(false);

        //WHEN
        await mockApp
          .post("/results")
          .set("Authorization", `Bearer ${uid}`)
          .send({ result: qualifying() })
          .expect(200);
        await mockApp
          .post("/results")
          .set("Authorization", `Bearer ${uid}`)
          .send({ result: qualifying(), eventLog })
          .expect(200);

        //THEN
        expect(saveIfFasterMock).not.toHaveBeenCalled();
      });

      it("still saves the result when keeping the log fails", async () => {
        //GIVEN
        saveIfFasterMock.mockRejectedValue(new Error("db down"));

        //WHEN
        await mockApp
          .post("/results")
          .set("Authorization", `Bearer ${uid}`)
          .send({ result: qualifying(), eventLog })
          .expect(200);

        //THEN
        expect(resultAddMock).toHaveBeenCalled();
      });
    });

    describe("bot check", () => {
      const implementedMock = vi.spyOn(Anticheat, "implemented");
      const detectBotMock = vi.spyOn(Anticheat, "detectBot");
      const validateResultMock = vi.spyOn(Anticheat, "validateResult");
      const saveIfFasterMock = vi.spyOn(EventLogsDal, "saveIfFaster");
      let eventLog: CompressedEventLog;
      beforeAll(async () => {
        eventLog = await compressEventLog(givenEventLog());
      });
      const fast = (result?: Partial<CompletedEvent>): CompletedEvent =>
        buildCompletedEvent({ wpm: 140, ...result });

      beforeEach(async () => {
        implementedMock.mockClear().mockReturnValue(true);
        detectBotMock.mockClear().mockReturnValue({ pass: true, logs: [] });
        validateResultMock
          .mockClear()
          .mockReturnValue({ pass: true, logs: [] });
        saveIfFasterMock.mockClear().mockResolvedValue(true);
        await enableSavedEventLog(false);
      });
      afterEach(() => {
        implementedMock.mockReset();
      });

      it.each([15, 30, 60, 120])(
        "checks the key timings from the log of a fast time %s result",
        async (seconds) => {
          //WHEN
          await mockApp
            .post("/results")
            .set("Authorization", `Bearer ${uid}`)
            .send({
              result: fast({ mode2: `${seconds}`, testDuration: seconds }),
              eventLog,
            })
            .expect(200);

          //THEN
          expect(detectBotMock).toHaveBeenCalledWith(
            expect.objectContaining({ wpm: 140 }),
            { keySpacing: [50], keyDuration: [30, 40] },
          );
          expect(validateResultMock).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ eventLog: givenEventLog() }),
          );
          // the saved event log is disabled
          expect(saveIfFasterMock).not.toHaveBeenCalled();
        },
      );

      it("rejects a fast result without a log", async () => {
        //WHEN
        const { body } = await mockApp
          .post("/results")
          .set("Authorization", `Bearer ${uid}`)
          .send({ result: fast() })
          .expect(464);

        //THEN
        expect(body.message).toEqual("Missing key data");
        expect(resultAddMock).not.toHaveBeenCalled();
      });

      it("rejects a log without keypresses", async () => {
        //GIVEN
        const empty = await compressEventLog({
          ...givenEventLog(),
          events: [],
        });

        //WHEN
        const { body } = await mockApp
          .post("/results")
          .set("Authorization", `Bearer ${uid}`)
          .send({ result: fast(), eventLog: empty })
          .expect(464);

        //THEN
        expect(body.message).toEqual("Missing key data");
        expect(detectBotMock).not.toHaveBeenCalled();
      });

      it("rejects a botted result", async () => {
        //GIVEN
        detectBotMock.mockReturnValue({ pass: false, logs: [] });

        //WHEN
        const { body } = await mockApp
          .post("/results")
          .set("Authorization", `Bearer ${uid}`)
          .send({ result: fast(), eventLog })
          .expect(465);

        //THEN
        expect(body.message).toEqual("Possible bot detected");
        expect(resultAddMock).not.toHaveBeenCalled();
      });

      it.each<[string, Partial<CompletedEvent>, object]>([
        ["at 130 wpm", { wpm: 130 }, {}],
        ["of 121 seconds", { mode2: "121", testDuration: 121 }, {}],
        ["words 10", { mode: "words", mode2: "10" }, {}],
        ["from a verified user", {}, { verified: true }],
        ["from a user opted out of leaderboards", {}, { lbOptOut: true }],
      ])(
        "neither requires nor checks the log of a result %s",
        async (_name, result, user) => {
          //GIVEN
          userGetMock.mockResolvedValue({ name: "bob", ...user } as any);

          //WHEN
          await mockApp
            .post("/results")
            .set("Authorization", `Bearer ${uid}`)
            .send({ result: fast(result) })
            .expect(200);
          await mockApp
            .post("/results")
            .set("Authorization", `Bearer ${uid}`)
            .send({ result: fast(result), eventLog })
            .expect(200);

          //THEN
          expect(detectBotMock).not.toHaveBeenCalled();
          expect(validateResultMock).not.toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ eventLog: expect.anything() }),
          );
        },
      );
    });

    // it("should fail invalid properties ", async () => {
    //GIVEN
    //WHEN
    // const { body } = await mockApp
    //   .post("/results")
    //   .set("Authorization", `Bearer ${uid}`)
    //   //TODO add all properties
    //   .send({ result: { acc: 25 } })
    //   .expect(422);
    //THEN
    /*
      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: [
        ],
      });
      */
    // });
  });
});

/** two keydowns 50ms apart, held 30ms and 40ms */
function givenEventLog(): EventLog {
  return {
    version: 1,
    context: {
      targetWords: ["ab"],
      mode: "time",
      mode2: "60",
      customTextLimitMode: "word",
      customTextLimitValue: 0,
      isFunboxWithNospacePropertyActive: false,
      bailedOut: false,
      hasKorean: false,
    },
    events: [
      { type: "timer", testMs: 0, data: { event: "start", timer: 0, date: 1 } },
      { type: "keydown", testMs: 100, data: { code: "KeyA" } },
      { type: "keyup", testMs: 130, data: { code: "KeyA" } },
      { type: "keydown", testMs: 150, data: { code: "KeyB" } },
      { type: "keyup", testMs: 190, data: { code: "KeyB" } },
    ],
  };
}

function buildCompletedEvent(result?: Partial<CompletedEvent>): CompletedEvent {
  return {
    acc: 86,
    afkDuration: 5,
    bailedOut: false,
    blindMode: false,
    charStats: [100, 2, 3, 5],
    chartData: { wpm: [1, 2, 3], burst: [50, 55, 56], err: [0, 2, 0] },
    consistency: 23.5,
    difficulty: "normal",
    funbox: [],
    hash: "hash",
    incompleteTestSeconds: 2,
    incompleteTests: [{ acc: 75, seconds: 10 }],
    keyConsistency: 12,
    language: "english",
    lazyMode: false,
    mode: "time",
    mode2: "15",
    numbers: false,
    punctuation: false,
    rawWpm: 99,
    restartCount: 4,
    tags: ["tagOneId", "tagTwoId"],
    testDuration: 15.1,
    timestamp: 1000,
    uid,
    wpmConsistency: 55,
    wpm: 80,
    stopOnLetter: false,
    //new required
    charTotal: 5,
    keyOverlap: 7,
    lastKeyToEnd: 9,
    startToFirstKey: 11,
    ...result,
  };
}

async function enablePremiumFeatures(enabled: boolean): Promise<void> {
  const mockConfig = await configuration;
  mockConfig.users.premium = { ...mockConfig.users.premium, enabled };

  vi.spyOn(Configuration, "getCachedConfiguration").mockResolvedValue(
    mockConfig,
  );
}
function givenDbResult(uid: string, customize?: Partial<DBResult>): DBResult {
  return {
    _id: new ObjectId(),
    wpm: Math.random() * 100,
    rawWpm: Math.random() * 100,
    charStats: [
      Math.round(Math.random() * 10),
      Math.round(Math.random() * 10),
      Math.round(Math.random() * 10),
      Math.round(Math.random() * 10),
    ],
    acc: 80 + Math.random() * 20, //min accuracy is 75%
    mode: "time",
    mode2: "60",
    timestamp: Math.round(Math.random() * 100),
    testDuration: 1 + Math.random() * 100,
    consistency: Math.random() * 100,
    keyConsistency: Math.random() * 100,
    uid,
    isPb: true,
    chartData: {
      wpm: [Math.random() * 100],
      burst: [Math.random() * 100],
      err: [Math.random() * 100],
    },
    name: "testName",
    ...customize,
  };
}

async function acceptApeKeys(enabled: boolean): Promise<void> {
  const mockConfig = await configuration;
  mockConfig.apeKeys = {
    ...mockConfig.apeKeys,
    acceptKeys: enabled,
  };

  vi.spyOn(Configuration, "getCachedConfiguration").mockResolvedValue(
    mockConfig,
  );
}

async function enableResultsSaving(enabled: boolean): Promise<void> {
  const mockConfig = await configuration;
  mockConfig.results = { ...mockConfig.results, savingEnabled: enabled };

  vi.spyOn(Configuration, "getCachedConfiguration").mockResolvedValue(
    mockConfig,
  );
}
async function enableUsersXpGain(enabled: boolean): Promise<void> {
  const mockConfig = await configuration;
  mockConfig.users.xp = { ...mockConfig.users.xp, enabled, funboxBonus: 1 };

  vi.spyOn(Configuration, "getCachedConfiguration").mockResolvedValue(
    mockConfig,
  );
}
async function enableSavedEventLog(
  enabled: boolean,
  required = true,
  keys = ["time60"],
): Promise<void> {
  const mockConfig = await configuration;
  mockConfig.results = {
    ...mockConfig.results,
    savedEventLog: { enabled, required, minWpm: 130, keys },
  };

  vi.spyOn(Configuration, "getCachedConfiguration").mockResolvedValue(
    mockConfig,
  );
}
