import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Deploys from "../../src/services/deploys";

const commit = (sha: string): object => ({
  sha,
  commit: {
    message: `fix ${sha}\n\nmore`,
    author: { name: "bob", date: "2027-01-01T00:00:00Z" },
  },
});
const run = (title: string, status: string, conclusion?: string): object => ({
  id: 1,
  display_title: title,
  status,
  conclusion: conclusion ?? null,
  created_at: "2027-01-01T00:00:00Z",
  updated_at: "2027-01-01T00:05:00Z",
  html_url: "https://github.com/x",
});

describe("deploys", () => {
  const fetchMock = vi.fn();
  let runs: object[];
  let now = Date.now();

  beforeEach(() => {
    runs = [];
    // later than the previous test, which could have started a deploy
    now += 60 * 60 * 1000;
    vi.useFakeTimers({ toFake: ["Date"], now });
    vi.stubEnv("GITHUB_DEPLOY_TOKEN", "github_pat_secret");
    vi.stubEnv("MODE", "production");
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset().mockImplementation(async (url: string) => {
      if (url.includes("/runs?")) return Response.json({ workflow_runs: runs });
      if (url.includes("/dispatches")) return Response.json({});
      if (url.includes("/commits/master")) {
        return Response.json(commit("0123456789abcdef"));
      }
      return Response.json({
        status: "ahead",
        total_commits: 2,
        commits: [commit("old"), commit("new")],
      });
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const dispatches = (): unknown[] =>
    fetchMock.mock.calls
      .filter(([url]) => (url as string).includes("/dispatches"))
      .map(
        ([, init]) => JSON.parse((init as { body: string }).body) as unknown,
      );

  it("should start the latest commit", async () => {
    runs = [run("Deploy Frontend · abc", "in_progress")];
    await Deploys.startDeploy("backend", "0123456789abcdef");

    expect(dispatches()).toEqual([
      {
        ref: "main",
        inputs: { target: "backend", commit: "0123456789abcdef" },
      },
    ]);
  });

  it("should know the runs of the admin panel, which has a space", async () => {
    runs = [run("Deploy Admin Panel · abc", "completed", "success")];
    const deploys = await Deploys.getDeploys();

    expect(deploys).toMatchObject([{ target: "admin-panel", commit: "abc" }]);
    expect(await Deploys.getLiveCommit("admin-panel", deploys)).toBe("abc");
  });

  it("should know the first runs, which had another name", async () => {
    runs = [
      run("Deploy Backend · def", "completed", "success"),
      run("tribe abc", "completed", "success"),
      run("something else", "completed", "success"),
    ];
    const deploys = await Deploys.getDeploys();

    expect(deploys).toHaveLength(2);
    expect(await Deploys.getLiveCommit("tribe", deploys)).toBe("abc");
  });

  it("should not start twice before GitHub lists the first one", async () => {
    const start = async (): Promise<void> =>
      Deploys.startDeploy("tribe", "0123456789abcdef");

    const results = await Promise.allSettled([start(), start()]);
    expect(results.map((it) => it.status)).toEqual(["fulfilled", "rejected"]);
    await expect(start()).rejects.toThrow("already");
    expect(dispatches()).toHaveLength(1);

    vi.setSystemTime(now + 61_000);
    await start();
    expect(dispatches()).toHaveLength(2);
  });

  it("should be able to try again after a failed start", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 500 }));
    const start = async (): Promise<void> =>
      Deploys.startDeploy("backend", "0123456789abcdef");

    await expect(start()).rejects.toMatchObject({ status: 503 });
    await start();
    expect(dispatches()).toHaveLength(1);
  });

  it("should never deploy in dev, even with a token", async () => {
    vi.stubEnv("MODE", "dev");

    expect(Deploys.isSetUp()).toBe(false);
    await expect(
      Deploys.startDeploy("backend", "0123456789abcdef"),
    ).rejects.toThrow("Disabled in dev");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("should not start an older commit or the same target twice", async () => {
    await expect(Deploys.startDeploy("backend", "old")).rejects.toThrow(
      "newer commit",
    );
    runs = [run("Deploy Backend · new", "queued")];
    await expect(
      Deploys.startDeploy("backend", "0123456789abcdef"),
    ).rejects.toThrow("already");
    expect(dispatches()).toEqual([]);
  });

  it("should read the runs and take tribe's live commit from them", async () => {
    runs = [
      run("Deploy Tribe · c", "in_progress"),
      run("Deploy Tribe · b", "completed", "failure"),
      run("something else", "completed", "success"),
      run("Deploy Tribe · a", "completed", "success"),
    ];
    const deploys = await Deploys.getDeploys();

    expect(deploys.map((it) => [it.commit, it.status])).toEqual([
      ["c", "running"],
      ["b", "failed"],
      ["a", "succeeded"],
    ]);
    expect(await Deploys.getLiveCommit("tribe", deploys)).toBe("a");
  });

  it("should list new commits, newest first and only their titles", async () => {
    const changes = await Deploys.getNewCommits("tribe", "a", "new");
    expect(fetchMock.mock.lastCall?.[0]).toContain("/compare/a...new");
    expect(changes?.commits.map((it) => it.title)).toEqual([
      "fix new",
      "fix old",
    ]);

    fetchMock.mockResolvedValueOnce(new Response("", { status: 404 }));
    expect(await Deploys.getNewCommits("tribe", "gone", "new")).toBeNull();
  });

  it("should not leak the token in errors", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 401 }));
    const error = await Deploys.getDeploys().catch((e: unknown) => e);

    expect(error).toMatchObject({ status: 503 });
    expect(JSON.stringify(error) + String(error)).not.toContain("secret");
  });
});
