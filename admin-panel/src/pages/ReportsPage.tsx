import type { ReportGroup } from "@monkeytype/contracts/admin";

import AsyncContent from "@frontend/components/common/AsyncContent";
import { createSignal, For, JSXElement, Show } from "solid-js";

import { Button } from "../components/Button";
import { openDialog } from "../components/Dialog";
import { Page } from "../components/Page";
import { Time } from "../components/Time";
import { api, load } from "../lib/api";
import { run, useLoad } from "../lib/query";

const RELOAD = [["getReports"]];

export function ReportsPage(): JSXElement {
  const [type, setType] = createSignal<"all" | ReportGroup["type"]>("all");
  const reports = useLoad(
    () => ["getReports"],
    async () => load(api.getReports()),
  );

  return (
    <Page
      title="reports"
      fa={{ icon: "fa-flag" }}
      actions={
        <For each={["all", "user", "quote"] as const}>
          {(it) => (
            <Button
              variant="text"
              text={it === "all" ? "all" : `${it}s`}
              active={type() === it}
              onClick={() => setType(it)}
            />
          )}
        </For>
      }
    >
      <AsyncContent queries={{ reports }}>
        {({ reportsData }) => (
          <div class="grid gap-4">
            <For
              each={reportsData().filter(
                (it) => type() === "all" || it.type === type(),
              )}
              fallback={<div class="text-sub">No reports.</div>}
            >
              {(group) => <ReportCard group={group} />}
            </For>
          </div>
        )}
      </AsyncContent>
    </Page>
  );
}

function ReportCard(props: { group: ReportGroup }): JSXElement {
  const reportIds = () => props.group.reports.map((it) => it.id);
  const language = () =>
    props.group.contentId.slice(0, props.group.contentId.lastIndexOf("-"));

  const [isBusy, setIsBusy] = createSignal(false);
  // a second click would tell everyone twice
  const send = async (
    request: () => Promise<{ status: number; body: unknown }>,
  ): Promise<boolean> => {
    if (isBusy()) return false;
    setIsBusy(true);
    const worked = await run(request(), RELOAD);
    setIsBusy(false);
    return worked;
  };
  const handle = async (accept: boolean, reason?: string): Promise<boolean> =>
    send(async () =>
      api.handleReports({ body: { reportIds: reportIds(), accept, reason } }),
    );

  return (
    <div class="grid gap-4 rounded bg-sub-alt p-4">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span class="text-sub">{props.group.type}</span>
        <Show
          when={props.group.type === "user"}
          fallback={
            <>
              <span class="text-xl">{props.group.contentId}</span>
              <span class="text-sub">
                {props.group.rating
                  ? `rated ${props.group.rating.average} by ${props.group.rating.ratings}`
                  : "not rated"}
              </span>
              <Button
                variant="text"
                fa={{ icon: "fa-external-link-alt" }}
                text="quotes file"
                href={`https://monkeytype.com/quotes/${language()}.json`}
              />
            </>
          }
        >
          <Button
            to="/users/$uid"
            params={{ uid: props.group.contentId }}
            variant="text"
            class="p-0 text-xl [--themable-button-text:var(--text-color)]"
            text={props.group.userName ?? "deleted user"}
          />
        </Show>
        <div class="flex flex-wrap gap-2 md:ml-auto">
          <Button
            class="bg-bg"
            fa={{ icon: "fa-check" }}
            text="approve"
            disabled={isBusy()}
            onClick={() => void handle(true)}
          />
          <Button
            class="bg-bg"
            fa={{ icon: "fa-times" }}
            text="deny"
            disabled={isBusy()}
            onClick={() =>
              openDialog({
                title: "deny reports",
                fields: [
                  {
                    name: "reason",
                    label: "reason, sent to everyone who reported it",
                    required: false,
                  },
                ],
                submit: "deny",
                onSubmit: async ({ reason }) => handle(false, reason),
              })
            }
          />
          <Button
            class="bg-bg"
            fa={{ icon: "fa-trash" }}
            text="delete"
            disabled={isBusy()}
            onClick={() =>
              openDialog({
                title: "delete reports",
                text: "Nobody who reported it will be told.",
                submit: "delete",
                danger: true,
                onSubmit: async () =>
                  send(async () =>
                    api.deleteReports({ body: { reportIds: reportIds() } }),
                  ),
              })
            }
          />
        </div>
      </div>
      <For each={props.group.reports}>
        {(report) => (
          <div class="grid gap-1 border-l-2 border-sub pl-4">
            <div class="flex flex-wrap gap-x-4 text-xs text-sub">
              <span class="text-main">{report.reason}</span>
              <Time value={report.timestamp} />
              <Button
                to="/users/$uid"
                params={{ uid: report.uid }}
                variant="text"
                class="p-0"
                text="reporter"
              />
            </div>
            <div class="wrap-anywhere">{report.comment}</div>
          </div>
        )}
      </For>
    </div>
  );
}
