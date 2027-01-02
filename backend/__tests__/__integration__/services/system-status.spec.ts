import { Configuration } from "@monkeytype/schemas/configuration";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BASE_CONFIGURATION } from "../../../src/constants/base-configuration";
import { recordJobRun } from "../../../src/dal/job-runs";
import * as db from "../../../src/init/db";
import * as SystemStatus from "../../../src/services/system-status";

const HOUR = 60 * 60 * 1000;
const NOW = 1_700_000_000_000;

describe("system status", () => {
  beforeEach(async () => {
    await db.collection("job-runs").deleteMany({});
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const getJob = async (
    name: string,
    configuration: Partial<Configuration> = {},
  ): Promise<unknown> =>
    (
      await SystemStatus.getJobs({ ...BASE_CONFIGURATION, ...configuration })
    ).find((it) => it.name === name);

  it("should remember the last success and failure of a job", async () => {
    await recordJobRun("send-emails", async () => undefined);
    vi.setSystemTime(NOW + 1);
    await expect(
      recordJobRun("send-emails", async () => {
        throw new Error("no connection");
      }),
    ).rejects.toThrow("no connection");

    expect(await getJob("send-emails")).toEqual({
      name: "send-emails",
      lastSuccess: NOW,
      lastFailure: NOW + 1,
      isOverdue: false,
    });
  });

  it("should tell which jobs didn't run again", async () => {
    await recordJobRun("delete-old-logs", async () => undefined);
    await recordJobRun("daily-leaderboard-results", async () => undefined);
    await recordJobRun("send-emails", async () => undefined);

    vi.setSystemTime(NOW + 24.5 * HOUR);
    const isOverdue = { isOverdue: true };
    expect(await getJob("delete-old-logs")).not.toMatchObject(isOverdue);

    vi.setSystemTime(NOW + 26 * HOUR);
    expect(await getJob("delete-old-logs")).toMatchObject(isOverdue);
    // doesn't run during maintenance, when turned off or without a schedule
    expect(
      await getJob("delete-old-logs", { maintenance: true }),
    ).not.toMatchObject(isOverdue);
    expect(await getJob("daily-leaderboard-results")).not.toMatchObject(
      isOverdue,
    );
    const { dailyLeaderboards } = BASE_CONFIGURATION;
    const rule = { language: "english", mode: "time", mode2: "15" };
    const getRewards = async (rules: (typeof rule)[]): Promise<unknown> =>
      getJob("daily-leaderboard-results", {
        dailyLeaderboards: {
          ...dailyLeaderboards,
          enabled: true,
          scheduleRewardsModeRules: rules,
        },
      });
    expect(await getRewards([])).not.toMatchObject(isOverdue);
    expect(await getRewards([rule])).toMatchObject(isOverdue);
    expect(await getJob("send-emails")).not.toMatchObject(isOverdue);
    // never recorded
    expect(await getJob("update-leaderboards")).toMatchObject({
      isOverdue: false,
    });
  });

  it("should read the version of the site", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ version: "1" }), {
        headers: { "last-modified": "Wed, 30 Dec 2026 13:06:38 GMT" },
      }),
    );
    expect(await SystemStatus.getSiteVersion()).toEqual({
      version: "1",
      deployedAt: Date.UTC(2026, 11, 30, 13, 6, 38),
    });

    fetchMock.mockResolvedValue(new Response("<html>"));
    expect(await SystemStatus.getSiteVersion()).toBeNull();
    fetchMock.mockRejectedValue(new Error("offline"));
    expect(await SystemStatus.getSiteVersion()).toBeNull();
  });
});
