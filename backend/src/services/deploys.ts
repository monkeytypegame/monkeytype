import {
  Deploy,
  DeployCommit,
  DeployTarget,
  DeployTargetSchema,
} from "@monkeytype/contracts/admin";
import { tryCatch } from "@monkeytype/util/trycatch";
import { z } from "zod";
import MonkeyError from "../utils/error";
import { isDevEnvironment } from "../utils/misc";
import { version } from "../version";
import { getSiteVersion } from "./system-status";

/**
 * Hotfixes are deployed by a GitHub Actions workflow in the infrastructure
 * repo, which has the keys of the servers. The token here can only start it.
 */
const WORKFLOW =
  "/repos/monkeytypegame/monkeytype-infrastructure/actions/workflows/hotfix.yml";

const REPOS: Record<DeployTarget, string> = {
  backend: "monkeytypegame/monkeytype",
  frontend: "monkeytypegame/monkeytype",
  "admin-panel": "monkeytypegame/monkeytype",
  tribe: "monkeytypegame/monkeytype-tribe",
};

const getName = (target: DeployTarget): string => target.replace("-", " ");

const CommitSchema = z.object({
  sha: z.string(),
  commit: z.object({
    message: z.string(),
    author: z.object({ name: z.string(), date: z.string() }).nullable(),
  }),
});
const ComparisonSchema = z.object({
  status: z.string(),
  total_commits: z.number(),
  commits: z.array(CommitSchema),
});
const RunsSchema = z.object({
  workflow_runs: z.array(
    z.object({
      id: z.number(),
      display_title: z.string(),
      status: z.string().nullable(),
      conclusion: z.string().nullable(),
      created_at: z.string(),
      updated_at: z.string(),
      html_url: z.string(),
    }),
  ),
});

const getToken = (): string => process.env["GITHUB_DEPLOY_TOKEN"] ?? "";

/** Never in dev, where a real token would deploy the live site. */
export function isSetUp(): boolean {
  return !isDevEnvironment() && getToken() !== "";
}

async function github(path: string, body?: object): Promise<Response> {
  if (!isSetUp()) {
    throw new MonkeyError(
      503,
      "Disabled in dev, or GITHUB_DEPLOY_TOKEN is not set",
    );
  }

  const { data: response } = await tryCatch(
    fetch(`https://api.github.com${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${getToken()}`,
        "User-Agent": "monkeytype",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(10_000),
    }),
  );
  if (response === null) throw new MonkeyError(503, "GitHub didn't answer");
  if (!response.ok) {
    throw new MonkeyError(
      503,
      `GitHub refused the request (${response.status})`,
      path,
    );
  }
  return response;
}

function toCommit({ sha, commit }: z.infer<typeof CommitSchema>): DeployCommit {
  return {
    hash: sha,
    // the rest of the message can be long
    title: commit.message.split("\n")[0] ?? "",
    author: commit.author?.name ?? "",
    timestamp: Date.parse(commit.author?.date ?? "") || 0,
  };
}

export async function getLatestCommit(
  target: DeployTarget,
): Promise<DeployCommit> {
  const response = await github(`/repos/${REPOS[target]}/commits/master`);
  return toCommit(CommitSchema.parse(await response.json()));
}

/** Newest first. */
export async function getDeploys(): Promise<Deploy[]> {
  // the most that GitHub allows, to also find the last one of each target
  const response = await github(`${WORKFLOW}/runs?per_page=100`);
  const { workflow_runs: runs } = RunsSchema.parse(await response.json());

  return runs.flatMap((run) => {
    // like `Deploy Backend · 895bc4c88119d2ddfccce25df14ac37986429c74`, the
    // first ones were only `backend 895bc4c88119d2ddfccce25df14ac37986429c74`
    const [, name = "", commit = ""] =
      /^(?:deploy )?(.+?) (?:· )?(\S+)$/.exec(
        run.display_title.toLowerCase(),
      ) ?? [];
    const target = DeployTargetSchema.safeParse(name.replace(" ", "-"));
    if (!target.success) return [];

    const isFinished = run.status === "completed";
    return [
      {
        id: run.id,
        target: target.data,
        commit,
        status: !isFinished
          ? ("running" as const)
          : run.conclusion === "success"
            ? ("succeeded" as const)
            : ("failed" as const),
        startedAt: Date.parse(run.created_at),
        finishedAt: isFinished ? Date.parse(run.updated_at) : undefined,
        url: run.html_url,
      },
    ];
  });
}

/** The commit that is live, as far as it's known. */
export async function getLiveCommit(
  target: DeployTarget,
  deploys: Deploy[],
): Promise<string | undefined> {
  if (target === "tribe" || target === "admin-panel") {
    // they don't tell their commit
    return deploys.find(
      (it) => it.target === target && it.status === "succeeded",
    )?.commit;
  }
  const live =
    target === "backend" ? version : (await getSiteVersion())?.version;
  // like 2026.12.30_14.05_161f2e7af
  return /_([0-9a-f]{7,40})$/.exec(live ?? "")?.[1];
}

/** What would go live, newest first. Null if it's not known what is live. */
export async function getNewCommits(
  target: DeployTarget,
  live: string | undefined,
  latest: string,
): Promise<{ count: number; commits: DeployCommit[] } | null> {
  if (live === undefined) return null;
  const { data } = await tryCatch(
    (async () => {
      const response = await github(
        `/repos/${REPOS[target]}/compare/${live}...${latest}`,
      );
      return ComparisonSchema.parse(await response.json());
    })(),
  );
  // for example a hotfix from a branch that was never merged
  if (data === null || !["ahead", "identical"].includes(data.status)) {
    return null;
  }
  return {
    count: data.total_commits,
    commits: data.commits.map(toCommit).toReversed(),
  };
}

const START_DURATION = 60 * 1000;
/** GitHub takes a moment to list a new run */
const startedAt = new Map<DeployTarget, number>();

export async function startDeploy(
  target: DeployTarget,
  commit: string,
): Promise<void> {
  if (Date.now() - (startedAt.get(target) ?? 0) < START_DURATION) {
    throw new MonkeyError(
      409,
      `The ${getName(target)} is already being deployed`,
    );
  }
  startedAt.set(target, Date.now());
  try {
    await dispatch(target, commit);
  } catch (e) {
    startedAt.delete(target);
    throw e;
  }
}

async function dispatch(target: DeployTarget, commit: string): Promise<void> {
  const [latest, deploys] = await Promise.all([
    getLatestCommit(target),
    getDeploys(),
  ]);
  if (latest.hash !== commit) {
    throw new MonkeyError(409, "There is a newer commit now, look at it first");
  }
  if (deploys.some((it) => it.target === target && it.status === "running")) {
    throw new MonkeyError(
      409,
      `The ${getName(target)} is already being deployed`,
    );
  }
  await github(`${WORKFLOW}/dispatches`, {
    ref: "main",
    inputs: { target, commit },
  });
}
