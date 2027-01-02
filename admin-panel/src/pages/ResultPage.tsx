import type { InspectResultResponse } from "@monkeytype/contracts/admin";

import AsyncContent from "@frontend/components/common/AsyncContent";
import { ChartJs } from "@frontend/components/common/ChartJs";
import { EventLogViewerPage } from "@frontend/components/pages/event-log-viewer/EventLogViewerPage";
import { showEventLogInViewer } from "@frontend/states/event-log-viewer";
import { showErrorNotification } from "@frontend/states/notifications";
import { getTheme } from "@frontend/theme/state";
import { decompressEventLog } from "@monkeytype/event-log/compress";
import { useNavigate, useParams } from "@tanstack/solid-router";
import { createSignal, JSXElement, onCleanup, onMount, Show } from "solid-js";

import { Button } from "../components/Button";
import { Details } from "../components/Details";
import { openDialog } from "../components/Dialog";
import { Json } from "../components/Json";
import { LogTable } from "../components/LogTable";
import { Page } from "../components/Page";
import { Time } from "../components/Time";
import { api, load } from "../lib/api";
import { can } from "../lib/me";
import { run, useLoad } from "../lib/query";

type Inspected = InspectResultResponse["data"];

const COMPARED = [
  ["wpm", "wpm"],
  ["acc", "accuracy"],
  ["consistency", "consistency"],
  ["keyConsistency", "key consistency"],
] as const;

export function ResultPage(): JSXElement {
  const params = useParams({ from: "/layout/users/$uid/results/$resultId" });
  const navigate = useNavigate();
  const inspected = useLoad(
    () => ["inspectResult", params()],
    async () => load(api.inspectResult({ params: params() })),
  );

  const remove = (): void => {
    // the dialog stays open if the page changes to another result
    const target = params();
    openDialog({
      title: "delete result",
      text: "Personal bests stay. This can't be undone.",
      submit: "delete",
      danger: true,
      onSubmit: async () => {
        const { uid } = target;
        const deleted = await run(api.deleteResult({ params: target }), [
          ["getUser", uid],
        ]);
        if (deleted) void navigate({ to: "/users/$uid", params: { uid } });
        return deleted;
      },
    });
  };

  return (
    <Page
      title="result"
      fa={{ icon: "fa-chart-line" }}
      actions={
        <Show when={can("deleteResult")}>
          <Button
            danger
            fa={{ icon: "fa-trash" }}
            text="delete"
            onClick={remove}
          />
        </Show>
      }
    >
      <AsyncContent queries={{ inspected }}>
        {({ inspectedData }) => <Inspector data={inspectedData()} />}
      </AsyncContent>
    </Page>
  );
}

function Inspector(props: { data: Inspected }): JSXElement {
  const result = () => props.data.result;
  const options = (): string =>
    [
      result().difficulty ?? "normal",
      result().punctuation ? "punctuation" : "",
      result().numbers ? "numbers" : "",
      result().lazyMode ? "lazy" : "",
      result().blindMode ? "blind" : "",
      result().bailedOut ? "bailed out" : "",
      ...(result().funbox ?? []),
    ]
      .filter((it) => it !== "")
      .join(", ");

  return (
    <div class="grid min-w-0 gap-8">
      <Details
        items={[
          [
            "user",
            <Button
              to="/users/$uid"
              params={{ uid: result().uid }}
              variant="text"
              class="p-0 [--themable-button-text:var(--text-color)]"
              text={props.data.userName}
            />,
          ],
          ["date", <Time value={result().timestamp} />],
          [
            "mode",
            `${result().mode} ${result().mode2} ${result().language ?? "english"}`,
          ],
          ["options", options()],
          ["raw", result().rawWpm],
          [
            "correct / incorrect / extra / missed",
            result().charStats?.join(" / ") ?? "",
          ],
          ["duration", `${result().testDuration}s`],
          ["afk", `${result().afkDuration ?? 0}s`],
          ["restarts before", result().restartCount ?? 0],
          ["personal best", result().isPb ? "yes" : "no"],
        ]}
      />
      <Comparison data={props.data} />
      <Show when={result().chartData !== "toolong"}>
        <ResultChart
          chartData={
            result().chartData as Exclude<
              Inspected["result"]["chartData"],
              "toolong"
            >
          }
        />
      </Show>
      <Show when={can("getUserLogs")}>
        <NearbyLogs uid={result().uid} timestamp={result().timestamp} />
      </Show>
      <details>
        <summary class="cursor-pointer text-sub">json</summary>
        <Json value={result()} />
      </details>
      <Show
        when={props.data.eventLog}
        keyed
        fallback={
          <div class="text-sub">
            No event log: only the fastest result of a mode keeps one.
          </div>
        }
      >
        {(eventLog) => <ResultEventLog data={eventLog.data} />}
      </Show>
    </div>
  );
}

/** How the result compares to what the user usually types. */
function Comparison(props: { data: Inspected }): JSXElement {
  const typical = () => props.data.typical;
  return (
    <div class="grid gap-2">
      <div class="text-xs text-sub">
        {typical() === null
          ? "no other results in this mode and language"
          : `compared to ${typical()?.count} other results in this mode and language`}
      </div>
      <div class="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {COMPARED.map(([field, name]) => (
          <div class="rounded bg-sub-alt p-4">
            <div class="text-xs text-sub">{name}</div>
            <div class="text-3xl">{props.data.result[field] ?? "-"}</div>
            <Show when={typical()}>
              {(it) => (
                <div class="text-xs text-sub">
                  usually {Math.round(it()[field].median * 100) / 100}, best{" "}
                  {it()[field].max}
                </div>
              )}
            </Show>
          </div>
        ))}
      </div>
    </div>
  );
}

function ResultChart(props: {
  chartData: Exclude<Inspected["result"]["chartData"], "toolong">;
}): JSXElement {
  return (
    <div class="h-64">
      <ChartJs
        name="inspectedResult"
        type="line"
        data={{
          labels: props.chartData.wpm.map((_, index) => `${index + 1}`),
          datasets: [
            {
              label: "wpm",
              data: props.chartData.wpm,
              borderColor: getTheme().main,
              pointRadius: 0,
              fill: false,
            },
            {
              label: "burst",
              data: props.chartData.burst,
              borderColor: getTheme().sub,
              pointRadius: 0,
              fill: false,
            },
            {
              label: "errors",
              data: props.chartData.err.map((it) => (it === 0 ? null : it)),
              borderColor: getTheme().error,
              backgroundColor: getTheme().error,
              pointStyle: "crossRot",
              showLine: false,
              fill: false,
              yAxisID: "errors",
            },
          ],
        }}
        options={{
          maintainAspectRatio: false,
          interaction: { mode: "index", intersect: false },
          scales: {
            x: { ticks: { maxRotation: 0, autoSkipPadding: 20 } },
            y: { min: 0 },
            errors: {
              position: "right",
              min: 0,
              suggestedMax: 5,
              ticks: { precision: 0 },
              grid: { display: false },
            },
          },
        }}
      />
    </div>
  );
}

function NearbyLogs(props: { uid: string; timestamp: number }): JSXElement {
  const logs = useLoad(
    () => ["getUserLogs", props.uid, props.timestamp],
    async () =>
      load(
        api.getUserLogs({
          params: { uid: props.uid },
          query: { around: props.timestamp },
        }),
      ),
  );
  return (
    <div class="grid min-w-0 gap-2">
      <div class="text-xs text-sub">
        logs within 10 minutes, including the anticheat&apos;s
      </div>
      <AsyncContent queries={{ logs }}>
        {({ logsData }) => <LogTable logs={logsData()} />}
      </AsyncContent>
    </div>
  );
}

function ResultEventLog(props: {
  data: NonNullable<Inspected["eventLog"]>["data"];
}): JSXElement {
  // the viewer reads a shared log once, so it has to be this result's by then
  const [isReady, setIsReady] = createSignal(false);
  let isGone = false;
  onCleanup(() => (isGone = true));
  onMount(() => {
    decompressEventLog(props.data).then(
      (log) => {
        if (isGone) return;
        showEventLogInViewer(log);
        setIsReady(true);
      },
      (error: unknown) =>
        showErrorNotification("Could not open the event log", { error }),
    );
  });
  return (
    <Show when={isReady()}>
      <EventLogViewerPage />
    </Show>
  );
}
