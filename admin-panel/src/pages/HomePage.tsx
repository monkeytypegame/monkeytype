import type { JobStatus } from "@monkeytype/contracts/admin";

import AsyncContent from "@frontend/components/common/AsyncContent";
import { Fa, FaProps } from "@frontend/components/common/Fa";
import { cn } from "@frontend/utils/cn";
import { Link } from "@tanstack/solid-router";
import { For, JSXElement, ParentProps, Show } from "solid-js";

import { Button } from "../components/Button";
import { Page } from "../components/Page";
import { PsaList } from "../components/PsaList";
import { Time } from "../components/Time";
import { TILE, ToolLinks } from "../components/ToolLinks";
import { UserSearch } from "../components/UserSearch";
import { api, load } from "../lib/api";
import { describeAction } from "../lib/format";
import { can, Endpoint } from "../lib/me";
import { useLoad } from "../lib/query";
import { SWITCHES } from "../lib/switches";

const SHOWN = 5;
const HOUR = 60 * 60 * 1000;

const CARDS: { needs: Endpoint; Content: () => JSXElement }[] = [
  { needs: "getConfiguration", Content: SiteStatus },
  { needs: "getReports", Content: Reports },
  { needs: "getErrors", Content: Errors },
  { needs: "getAuditLog", Content: AdminActions },
  { needs: "getSystem", Content: Versions },
  { needs: "getSystem", Content: Jobs },
  { needs: "deletePsa", Content: Psas },
];

/** What needs attention, as far as the admin's level can see it. */
export function HomePage(): JSXElement {
  const cards = () => CARDS.filter((it) => can(it.needs));
  return (
    <Page title="home" fa={{ icon: "fa-home" }}>
      <Show when={can("deploy") || can("getConfiguration")}>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))]">
          <Show when={can("deploy")}>
            <Button
              to="/deploy"
              fa={{ icon: "fa-rocket" }}
              class={cn(
                TILE,
                "[--themable-button-bg:var(--main-color)] [--themable-button-text:var(--bg-color)]",
              )}
              text="deploy"
            />
          </Show>
          <Show when={can("getConfiguration")}>
            <Button
              to="/configuration"
              fa={{ icon: "fa-cog" }}
              class={TILE}
              text="configuration"
            />
          </Show>
          <Show when={can("updateConfiguration")}>
            <Button
              to="/panic"
              fa={{ icon: "fa-exclamation-triangle" }}
              class={cn(
                TILE,
                // fills the second row on phones
                "max-sm:last:odd:col-span-2",
                "[--themable-button-bg:var(--error-color)] [--themable-button-text:var(--bg-color)]",
              )}
              text="panic"
            />
          </Show>
        </div>
      </Show>
      <UserSearch large />
      <Show when={can("getTools")}>
        <ToolLinks />
      </Show>
      {/* stacked in columns, so a tall card leaves no gap next to it */}
      <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <For each={[0, 1]}>
          {(column) => (
            <div class="contents xl:grid xl:min-w-0 xl:grid-cols-1 xl:gap-4">
              <For each={cards()}>
                {(card, index) => (
                  <Show when={index() % 2 === column}>
                    {/* keeps the order when there is only one column */}
                    <div class="min-w-0" style={{ order: index() }}>
                      <card.Content />
                    </div>
                  </Show>
                )}
              </For>
            </div>
          )}
        </For>
      </div>
    </Page>
  );
}

function Card(
  props: ParentProps<{
    title: string;
    fa: FaProps;
    to?:
      | "/reports"
      | "/errors"
      | "/audit-log"
      | "/psas"
      | "/configuration"
      | "/panic";
  }>,
): JSXElement {
  return (
    <section class="grid min-w-0 grid-cols-1 gap-3 rounded border-2 border-sub-alt p-4">
      <Show
        when={props.to}
        fallback={
          <div class="flex items-center gap-2 text-sub">
            <Fa {...props.fa} />
            {props.title}
          </div>
        }
      >
        {(to) => (
          <Link
            to={to()}
            class="flex items-center gap-2 text-sub hover:text-text"
          >
            <Fa {...props.fa} />
            {props.title}
            <Fa icon="fa-chevron-right" class="ml-auto text-xs" />
          </Link>
        )}
      </Show>
      {props.children}
    </section>
  );
}

function Psas(): JSXElement {
  return (
    <Card title="psas" fa={{ icon: "fa-bullhorn" }} to="/psas">
      <PsaList />
    </Card>
  );
}

function SiteStatus(): JSXElement {
  const configuration = useLoad(
    () => ["getConfiguration"],
    async () => load(api.getConfiguration()),
  );
  return (
    <Card
      title="site"
      fa={{ icon: "fa-power-off" }}
      to={can("updateConfiguration") ? "/panic" : "/configuration"}
    >
      <AsyncContent queries={{ configuration }}>
        {({ configurationData }) => (
          <div class="flex flex-wrap gap-2">
            <For
              each={SWITCHES.filter(
                (it) => it.get(configurationData()) !== (it.usual ?? true),
              )}
              fallback="Everything is turned on."
            >
              {(it) => (
                <span class="rounded-half bg-error px-2 py-1 text-xs text-bg">
                  {it.label} {it.get(configurationData()) ? "on" : "off"}
                </span>
              )}
            </For>
          </div>
        )}
      </AsyncContent>
    </Card>
  );
}

function Reports(): JSXElement {
  const reports = useLoad(
    () => ["getReports"],
    async () => load(api.getReports()),
  );
  return (
    <Card title="open reports" fa={{ icon: "fa-flag" }} to="/reports">
      <AsyncContent queries={{ reports }}>
        {({ reportsData }) => (
          <>
            <Show when={reportsData().length > 0} fallback="No open reports.">
              <div>
                <span class="text-3xl">{reportsData().length}</span>{" "}
                <span class="text-sub">reported, the most often:</span>
              </div>
            </Show>
            <For
              each={reportsData()
                .toSorted((a, b) => b.reports.length - a.reports.length)
                .slice(0, SHOWN)}
            >
              {(group) => (
                <div class="flex justify-between gap-4 text-sm">
                  <span class="min-w-0 wrap-anywhere">
                    <Show
                      when={group.type === "user"}
                      fallback={`quote ${group.contentId}`}
                    >
                      <Button
                        to="/users/$uid"
                        params={{ uid: group.contentId }}
                        variant="text"
                        class="p-0 [--themable-button-text:var(--text-color)]"
                        text={group.userName ?? "deleted user"}
                      />
                    </Show>
                  </span>
                  <span class="shrink-0 text-sub">{group.reports.length}x</span>
                </div>
              )}
            </For>
          </>
        )}
      </AsyncContent>
    </Card>
  );
}

function Errors(): JSXElement {
  const errors = useLoad(
    () => ["getErrors", 0],
    async () => load(api.getErrors({ query: { offset: 0 } })),
  );
  return (
    <Card title="server errors" fa={{ icon: "fa-bug" }} to="/errors">
      <AsyncContent queries={{ errors }}>
        {({ errorsData }) => {
          const lastHour = () =>
            errorsData().filter((it) => it.timestamp > Date.now() - HOUR)
              .length;
          // only the newest ones are loaded
          const isMore = () =>
            lastHour() > 0 && lastHour() === errorsData().length;
          return (
            <>
              <div>
                <span class="text-3xl">
                  {lastHour()}
                  {isMore() ? "+" : ""}
                </span>{" "}
                <span class="text-sub">in the last hour</span>
              </div>
              <For each={errorsData().slice(0, SHOWN)}>
                {(error) => (
                  <div class="flex justify-between gap-4 text-sm">
                    <span class="min-w-0 truncate">
                      <span class="text-error">{error.status}</span>{" "}
                      {error.message}
                    </span>
                    <span class="shrink-0 text-sub">
                      <Time value={error.timestamp} age />
                    </span>
                  </div>
                )}
              </For>
            </>
          );
        }}
      </AsyncContent>
    </Card>
  );
}

function AdminActions(): JSXElement {
  const entries = useLoad(
    () => ["getAuditLog", 0],
    async () => load(api.getAuditLog({ query: { offset: 0 } })),
  );
  return (
    <Card
      title="what everyone did last"
      fa={{ icon: "fa-history" }}
      to="/audit-log"
    >
      <AsyncContent queries={{ entries }}>
        {({ entriesData }) => (
          <For
            each={entriesData().slice(0, SHOWN)}
            fallback="Nothing happened yet."
          >
            {(entry) => (
              <div class="flex justify-between gap-4 text-sm">
                <span class="min-w-0 truncate">
                  <span class="text-main">{entry.actor}</span>{" "}
                  {describeAction(entry.action)} {entry.targetName}
                  <Show when={!entry.success}>
                    <span class="text-error"> failed</span>
                  </Show>
                </span>
                <span class="shrink-0 text-sub">
                  <Time value={entry.timestamp} age />
                </span>
              </div>
            )}
          </For>
        )}
      </AsyncContent>
    </Card>
  );
}

const useSystem = () =>
  useLoad(
    () => ["getSystem"],
    async () => load(api.getSystem()),
  );

function Versions(): JSXElement {
  const system = useSystem();
  return (
    <Card title="live version" fa={{ icon: "fa-code-branch" }}>
      <AsyncContent queries={{ system }}>
        {({ systemData }) => (
          <>
            <Version
              name="site"
              version={systemData().site?.version}
              event="deployed"
              time={systemData().site?.deployedAt}
            />
            <Version
              name="api"
              version={systemData().api.version}
              event="started"
              time={systemData().api.startedAt}
            />
          </>
        )}
      </AsyncContent>
    </Card>
  );
}

function Version(props: {
  name: string;
  version: string | undefined;
  event: string;
  time: number | undefined;
}): JSXElement {
  // like 2026.12.30_14.05_161f2e7af
  const commit = () => /_([0-9a-f]{7,40})$/.exec(props.version ?? "")?.[1];
  return (
    <div class="flex flex-wrap justify-between gap-x-4 text-sm">
      <span class="min-w-0 wrap-anywhere">
        <span class="text-sub">{props.name}</span>{" "}
        <Show when={commit()} fallback={props.version ?? "couldn't be loaded"}>
          {(hash) => (
            <Button
              href={`https://github.com/monkeytypegame/monkeytype/commit/${hash()}`}
              variant="text"
              class="p-0 [--themable-button-text:var(--text-color)]"
              text={props.version}
            />
          )}
        </Show>
      </span>
      <Show when={props.time}>
        {(time) => (
          <span class="text-sub">
            {props.event} <Time value={time()} age />
          </span>
        )}
      </Show>
    </div>
  );
}

function Jobs(): JSXElement {
  const system = useSystem();
  return (
    <Card title="background jobs" fa={{ icon: "fa-tasks" }}>
      <AsyncContent queries={{ system }}>
        {({ systemData }) => (
          <For each={systemData().jobs}>{(job) => <Job job={job} />}</For>
        )}
      </AsyncContent>
    </Card>
  );
}

function Job(props: { job: JobStatus }): JSXElement {
  const recentFailure = () => {
    const { lastFailure = 0 } = props.job;
    return lastFailure > Date.now() - 24 * HOUR ? lastFailure : undefined;
  };
  return (
    <div class="flex flex-wrap justify-between gap-x-4 text-sm">
      {props.job.name.replaceAll("-", " ")}
      <span class="flex flex-wrap gap-x-4">
        <Show when={recentFailure()}>
          {(time) => (
            <span class="text-error">
              failed <Time value={time()} age />
            </span>
          )}
        </Show>
        <span class={props.job.isOverdue ? "text-error" : "text-sub"}>
          <Show when={props.job.lastSuccess} fallback="no run recorded yet">
            {(time) => (
              <>
                {props.job.isOverdue ? "overdue, ran " : "ran "}
                <Time value={time()} age />
              </>
            )}
          </Show>
        </span>
      </span>
    </div>
  );
}
