import type {
  Deploy,
  DeployCommit,
  DeployPreview,
  DeployTarget,
} from "@monkeytype/contracts/admin";

import AsyncContent from "@frontend/components/common/AsyncContent";
import { Fa } from "@frontend/components/common/Fa";
import { typedKeys } from "@monkeytype/util/objects";
import { useQuery } from "@tanstack/solid-query";
import { createSignal, For, JSXElement, Show } from "solid-js";
import { envConfig } from "virtual:env-config";

import { Button } from "../components/Button";
import { openDialog } from "../components/Dialog";
import { Page } from "../components/Page";
import { Time } from "../components/Time";
import { api, load } from "../lib/api";
import { answerWithPasskey } from "../lib/passkeys";
import { queryClient, run } from "../lib/query";

const SHOWN = 8;
// also works when the api is down
const WORKFLOW =
  "https://github.com/monkeytypegame/monkeytype-infrastructure/actions/workflows/hotfix.yml";

const TARGETS: Record<DeployTarget, { repo: string; warning: string }> = {
  backend: {
    repo: "monkeytype",
    warning:
      "The API is down for a few seconds. Also uses the latest anticheat.",
  },
  frontend: {
    repo: "monkeytype",
    warning: "Everybody gets the new site the next time they load it.",
  },
  "admin-panel": {
    repo: "monkeytype",
    warning: "Every admin gets the new panel the next time they load it.",
  },
  tribe: {
    repo: "monkeytype-tribe",
    warning: "Ends all races, after players saw a warning for 60 seconds.",
  },
};

const getName = (target: DeployTarget): string => target.replace("-", " ");

// GitHub needs a moment until it lists a new run
const STARTING_TIME = 30_000;

export function DeployPage(): JSXElement {
  const [startedAt, setStartedAt] = createSignal(0);
  const data = useQuery(() => ({
    queryKey: ["getDeploys"],
    // in an object because AsyncContent shows nothing for null
    queryFn: async () => ({ loaded: await load(api.getDeploys()) }),
    refetchInterval: ({ state }) =>
      Date.now() - startedAt() < STARTING_TIME ||
      state.data?.loaded?.deploys.some((it) => it.status === "running") === true
        ? 5000
        : false,
  }));

  const deploy = async ({
    target,
    latest,
  }: DeployPreview): Promise<boolean> => {
    const body = { target, commit: latest.hash };
    const request = async (): ReturnType<typeof api.deploy> => {
      const started = await load(api.getDeployOptions({ body }));
      const answer = await answerWithPasskey(started);
      return api.deploy({ body: { ...body, ...answer } });
    };
    const done = await run(request());
    if (done) setStartedAt(Date.now());
    // after a refusal, there can be a newer commit
    void queryClient.invalidateQueries({ queryKey: ["getDeploys"] });
    return done;
  };

  const ask = (preview: DeployPreview): void =>
    openDialog({
      title: `deploy ${getName(preview.target)}`,
      text: `${TARGETS[preview.target].warning}\n\nDeploys the latest master, without a new version or changelog.`,
      details: () => <Changes preview={preview} />,
      submit: "confirm with passkey",
      danger: true,
      onSubmit: async () => deploy(preview),
    });

  return (
    <Page
      title="deploy"
      fa={{ icon: "fa-rocket" }}
      actions={
        <Button
          variant="text"
          href={WORKFLOW}
          fa={{ icon: "fa-github", variant: "brand" }}
          text="open on github"
        />
      }
    >
      <AsyncContent queries={{ data }}>
        {({ dataData }) => (
          <Show
            when={dataData().loaded !== null || envConfig.isDevelopment}
            fallback="The API has no GITHUB_DEPLOY_TOKEN, so it can't deploy."
          >
            <Deploys data={dataData().loaded} onDeploy={ask} />
          </Show>
        )}
      </AsyncContent>
    </Page>
  );
}

/** Without data it only shows the layout, because deploys are disabled in dev. */
function Deploys(props: {
  data: { deploys: Deploy[]; previews: DeployPreview[] } | null;
  onDeploy: (preview: DeployPreview) => void;
}): JSXElement {
  return (
    <div class="grid gap-8">
      <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 2xl:grid-cols-4">
        <For each={typedKeys(TARGETS)}>
          {(target) => (
            <Target
              target={target}
              preview={props.data?.previews.find((it) => it.target === target)}
              isRunning={
                props.data?.deploys.some(
                  (it) => it.target === target && it.status === "running",
                ) ?? false
              }
              onDeploy={props.onDeploy}
            />
          )}
        </For>
      </div>
      <div class="grid gap-2">
        <div class="text-sub">last deploys</div>
        <For each={props.data?.deploys} fallback="None yet.">
          {(deploy) => <Run deploy={deploy} />}
        </For>
      </div>
    </div>
  );
}

function Target(props: {
  target: DeployTarget;
  preview: DeployPreview | undefined;
  isRunning: boolean;
  onDeploy: (preview: DeployPreview) => void;
}): JSXElement {
  const text = (): string => {
    if (props.preview === undefined) return "disabled in dev";
    return props.isRunning ? "deploying" : `deploy ${getName(props.target)}`;
  };
  return (
    <section class="grid min-w-0 grid-cols-1 gap-4 rounded border-2 border-sub-alt p-4">
      <div class="text-xl">{getName(props.target)}</div>
      <Button
        class="py-3"
        fa={{
          icon: props.isRunning ? "fa-circle-notch" : "fa-rocket",
          spin: props.isRunning,
        }}
        text={text()}
        disabled={props.isRunning || props.preview === undefined}
        onClick={() => {
          if (props.preview !== undefined) props.onDeploy(props.preview);
        }}
      />
      <Show
        when={props.preview}
        fallback={
          <div class="text-sm text-sub">The new commits are listed here.</div>
        }
      >
        {(preview) => <Changes preview={preview()} />}
      </Show>
    </section>
  );
}

/** What a deploy would change. */
function Changes(props: { preview: DeployPreview }): JSXElement {
  const changes = () => props.preview.changes;
  const more = () => (changes()?.count ?? 0) - SHOWN;
  return (
    <div class="grid grid-cols-1 gap-2 text-sm">
      <Show
        when={changes()}
        fallback={
          <>
            <div class="text-sub">
              Unknown what is live. The latest commit is:
            </div>
            <Commit
              target={props.preview.target}
              commit={props.preview.latest}
            />
          </>
        }
      >
        {(it) => (
          <>
            <div class="text-sub">
              {it().count === 0
                ? "The latest commit is already live."
                : `${it().count} new ${it().count === 1 ? "commit" : "commits"}`}
            </div>
            <For each={it().commits.slice(0, SHOWN)}>
              {(commit) => (
                <Commit target={props.preview.target} commit={commit} />
              )}
            </For>
            <Show when={more() > 0}>
              <div class="text-sub">and {more()} older</div>
            </Show>
          </>
        )}
      </Show>
    </div>
  );
}

const getCommitUrl = (target: DeployTarget, hash: string): string =>
  `https://github.com/monkeytypegame/${TARGETS[target].repo}/commit/${hash}`;

function Commit(props: {
  target: DeployTarget;
  commit: DeployCommit;
}): JSXElement {
  return (
    <div class="min-w-0 wrap-anywhere">
      <a
        class="text-text hover:text-main"
        href={getCommitUrl(props.target, props.commit.hash)}
        target="_blank"
        rel="noreferrer"
      >
        {props.commit.title}
      </a>{" "}
      <span class="text-xs text-sub">
        {props.commit.author}, <Time value={props.commit.timestamp} age />
      </span>
    </div>
  );
}

const STATUS = {
  running: { icon: "fa-circle-notch", class: "text-main" },
  succeeded: { icon: "fa-check", class: "text-main" },
  failed: { icon: "fa-times", class: "text-error" },
} as const;

function Run(props: { deploy: Deploy }): JSXElement {
  return (
    <div class="flex flex-wrap items-center gap-x-4 gap-y-1 rounded bg-sub-alt p-4">
      <span class={STATUS[props.deploy.status].class}>
        <Fa
          icon={STATUS[props.deploy.status].icon}
          spin={props.deploy.status === "running"}
        />{" "}
        {props.deploy.status}
      </span>
      <span>{getName(props.deploy.target)}</span>
      <span class="text-sub">{props.deploy.commit.slice(0, 7)}</span>
      <span class="text-sub">
        <Time value={props.deploy.startedAt} age />
      </span>
      <Button
        variant="text"
        class="ml-auto"
        href={props.deploy.url}
        text="see what happened"
      />
    </div>
  );
}
