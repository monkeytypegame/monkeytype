import { describe, expect, it, vi } from "vitest";
import { CompletedEvent } from "@monkeytype/schemas/results";
import { AddResultRequest } from "@monkeytype/contracts/results";
import * as ResultController from "../../../src/api/controllers/result";
import { MonkeyRequest } from "../../../src/api/types";
import { BASE_CONFIGURATION } from "../../../src/constants/base-configuration";
import * as ResultDal from "../../../src/dal/result";
import * as UserDal from "../../../src/dal/user";
import { createUser } from "../../__testData__/users";

describe("saving results", () => {
  it("saves one result at a time for each user", async () => {
    //GIVEN
    const { uid } = await createUser({ addedAt: 0 });
    const other = await createUser({ addedAt: 0 });

    //WHEN
    const outcomes = await Promise.allSettled([
      ...Array.from({ length: 20 }, async (_, i) => addResult(uid, `${i}`)),
      addResult(other.uid, "other"),
    ]);

    //THEN
    expect(outcomes.filter((it) => it.status === "fulfilled")).toHaveLength(2);
    expect(await ResultDal.getResults(uid)).toHaveLength(1);
    expect(await ResultDal.getResults(other.uid)).toHaveLength(1);
    expect((await UserDal.getUser(uid, "test")).completedTests).toEqual(1);
  });

  it("saves the next result after one was rejected", async () => {
    //GIVEN
    const { uid } = await createUser({ addedAt: 0 });
    await expect(addResult(uid, "a", { acc: 50 })).rejects.toThrow(
      "Accuracy too low",
    );

    //WHEN / THEN
    await addResult(uid, "b");
    expect(await ResultDal.getResults(uid)).toHaveLength(1);
  });

  it("saves the next result when one is stuck for a minute", async () => {
    //GIVEN
    const { uid } = await createUser({ addedAt: 0 });
    vi.spyOn(UserDal, "getUser").mockReturnValueOnce(
      Promise.race([]), // never settles
    );
    void addResult(uid, "a");
    const now = performance.now();
    const nowMock = vi.spyOn(performance, "now");

    //WHEN / THEN
    nowMock.mockReturnValue(now + 50_000);
    await expect(addResult(uid, "b")).rejects.toThrow(
      "Your previous result is still being saved",
    );
    nowMock.mockReturnValue(now + 61_000);
    await addResult(uid, "b");
    nowMock.mockRestore();
    expect(await ResultDal.getResults(uid)).toHaveLength(1);
  });
});

async function addResult(
  uid: string,
  hash: string,
  customize?: Partial<CompletedEvent>,
): Promise<unknown> {
  const result: CompletedEvent = {
    acc: 86,
    afkDuration: 0,
    bailedOut: false,
    blindMode: false,
    charStats: [100, 2, 3, 5],
    chartData: { wpm: [1, 2, 3], burst: [50, 55, 56], err: [0, 2, 0] },
    consistency: 23.5,
    difficulty: "normal",
    funbox: [],
    hash,
    incompleteTestSeconds: 0,
    incompleteTests: [],
    keyConsistency: 12,
    language: "english",
    lazyMode: false,
    mode: "time",
    // no leaderboard, its tests use the same database
    mode2: "30",
    numbers: false,
    punctuation: false,
    rawWpm: 99,
    restartCount: 0,
    tags: [],
    testDuration: 30,
    timestamp: 1000,
    uid,
    wpmConsistency: 55,
    wpm: 80,
    stopOnLetter: false,
    charTotal: 5,
    keyOverlap: 7,
    lastKeyToEnd: 9,
    startToFirstKey: 11,
    ...customize,
  };
  return ResultController.addResult({
    ctx: {
      configuration: {
        ...BASE_CONFIGURATION,
        users: {
          ...BASE_CONFIGURATION.users,
          lastHashesCheck: { enabled: true, maxHashes: 5 },
        },
      },
      decodedToken: { uid, type: "Bearer", email: "" },
    },
    body: { result },
    raw: { headers: {} },
  } as unknown as MonkeyRequest<undefined, AddResultRequest>);
}
