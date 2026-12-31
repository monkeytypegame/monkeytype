import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/ts/ape", () => ({
  default: { results: { get: vi.fn(), updateTagsBatch: vi.fn() } },
}));

import Ape from "../../src/ts/ape";
import {
  __testing,
  getLastResult,
  updateTagsBatch,
  waitForResultsReady,
} from "../../src/ts/collections/results";
import { setTestUserId } from "../__harness__/auth-user";

/** Lets a queued effect update run (a set signal flushes on the next turn). */
async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

/** Polls until the predicate holds; fetches settle across microtask turns. */
async function waitFor(predicate: () => boolean, what: string): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > 2_000) {
      throw new Error(`timed out waiting for ${what}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function mockResults(
  ids: { _id: string; timestamp: number; tags?: string[] }[],
): void {
  vi.mocked(Ape.results.get).mockResolvedValue({
    status: 200,
    body: {
      message: "",
      data: ids.map((it) => ({
        ...it,
        wpm: 100,
        rawWpm: 100,
        acc: 100,
        consistency: 100,
        testDuration: 15,
        mode: "time",
        mode2: "15",
        charStats: [0, 0, 0, 0],
      })),
    },
  } as never);
}

describe("results collection: last result", () => {
  beforeEach(async () => {
    setTestUserId(null);
    await flush();
  });

  it("is cleared on sign out, so the next user gets their own", async () => {
    mockResults([
      { _id: "a-old", timestamp: 1 },
      { _id: "a-new", timestamp: 2 },
    ]);
    setTestUserId("userA");
    // the account route's loader starts the download the same way
    await waitForResultsReady();
    await waitFor(() => getLastResult() !== undefined, "user A's results");
    expect(getLastResult()?._id).toBe("a-new");

    setTestUserId(null);
    await flush();
    expect(getLastResult()).toBeUndefined();

    mockResults([{ _id: "b-only", timestamp: 3 }]);
    setTestUserId("userB");
    await waitForResultsReady();
    await waitFor(() => getLastResult() !== undefined, "user B's results");
    expect(getLastResult()?._id).toBe("b-only");
  });
});

describe("results collection: batch tag update", () => {
  beforeEach(async () => {
    setTestUserId(null);
    await flush();
    vi.mocked(Ape.results.updateTagsBatch).mockReset();
  });

  function tagsById(): Record<string, string[]> {
    return Object.fromEntries(
      __testing.getResults().map((it) => [it._id, [...it.tags].sort()]),
    );
  }

  async function givenResults(): Promise<void> {
    mockResults([
      { _id: "r1", timestamp: 1, tags: ["keep", "drop"] },
      { _id: "r2", timestamp: 2, tags: [] },
      { _id: "r3", timestamp: 3, tags: ["drop"] },
    ]);
    setTestUserId("user");
    await waitForResultsReady();
    await waitFor(() => getLastResult() !== undefined, "results");
  }

  it("adds and removes tags on the selected results only", async () => {
    await givenResults();
    vi.mocked(Ape.results.updateTagsBatch).mockResolvedValue({
      status: 200,
      body: { message: "", data: { tagPbs: [] } },
    } as never);

    await updateTagsBatch({
      resultIds: ["r1", "r2"],
      addTagIds: ["new"],
      removeTagIds: ["drop"],
    });

    expect(Ape.results.updateTagsBatch).toHaveBeenCalledWith({
      body: {
        resultIds: ["r1", "r2"],
        addTagIds: ["new"],
        removeTagIds: ["drop"],
      },
    });
    expect(tagsById()).toEqual({
      r1: ["keep", "new"],
      r2: ["new"],
      r3: ["drop"],
    });
  });

  it("rolls back when the request fails", async () => {
    await givenResults();
    vi.mocked(Ape.results.updateTagsBatch).mockResolvedValue({
      status: 500,
      body: { message: "nope" },
    } as never);

    await expect(
      updateTagsBatch({
        resultIds: ["r1"],
        addTagIds: ["new"],
        removeTagIds: [],
      }),
    ).rejects.toThrow("Failed to update result tags: nope");

    expect(tagsById()["r1"]).toEqual(["drop", "keep"]);
  });
});
