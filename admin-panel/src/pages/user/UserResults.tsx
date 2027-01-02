import type { AdminUser } from "@monkeytype/contracts/admin";

import { ResultMinified } from "@monkeytype/schemas/results";
import { createMemo, createSignal, For, JSXElement, Show } from "solid-js";

import { Button } from "../../components/Button";
import { DataTable } from "../../components/DataTable";
import { openDialog, SELECT_CLASS } from "../../components/Dialog";
import { LoadMore } from "../../components/LoadMore";
import { Time } from "../../components/Time";
import { api, load } from "../../lib/api";
import { can } from "../../lib/me";
import { run } from "../../lib/query";
import { TypingTimeline } from "./TypingTimeline";

type SortBy = "timestamp" | "wpm" | "rawWpm" | "acc" | "consistency";

type Filters = ReturnType<typeof createFilters>;

function createFilters() {
  const [getMode, setMode] = createSignal("");
  const [getMinWpm, setMinWpm] = createSignal(0);
  const [getSortBy, setSortBy] = createSignal<SortBy>("timestamp");
  return { getMode, setMode, getMinWpm, setMinWpm, getSortBy, setSortBy };
}

export function UserResults(props: { user: AdminUser }): JSXElement {
  // here, so that they stay when more results are loaded
  const filters = createFilters();
  return (
    <LoadMore
      pageSizes={[100, 1000]}
      load={async (offset, limit) =>
        load(
          api.getUserResults({
            params: { uid: props.user.uid },
            query: { offset, limit },
          }),
        )
      }
    >
      {(results, reload) => (
        <ResultList
          user={props.user}
          filters={filters}
          results={results()}
          reload={reload}
        />
      )}
    </LoadMore>
  );
}

const modeOf = (result: ResultMinified): string =>
  `${result.mode} ${result.mode2}`;

function ResultList(props: {
  user: AdminUser;
  filters: Filters;
  results: ResultMinified[];
  reload: () => void;
}): JSXElement {
  // oxlint-disable-next-line solid/reactivity -- always the same object
  const { getMode, setMode, getMinWpm, setMinWpm, getSortBy, setSortBy } =
    props.filters;
  const modes = createMemo(() =>
    [...new Set(props.results.map(modeOf))].sort(),
  );
  const shown = createMemo(() =>
    props.results
      .filter(
        (it) =>
          it.wpm >= getMinWpm() &&
          (getMode() === "" ||
            !modes().includes(getMode()) ||
            modeOf(it) === getMode()),
      )
      .sort((a, b) => (b[getSortBy()] ?? 0) - (a[getSortBy()] ?? 0)),
  );
  const withLog = createMemo(
    () => new Set(props.user.eventLogs.map((it) => it.resultId)),
  );

  const sortable = (name: string, field: SortBy) => ({
    name: getSortBy() === field ? `${name} ↓` : name,
    onHeaderClick: () => setSortBy(field),
  });

  const remove = (result: ResultMinified): void =>
    openDialog({
      title: "delete result",
      text: `${modeOf(result)}, ${result.wpm} wpm. Personal bests stay. This can't be undone.`,
      submit: "delete",
      danger: true,
      onSubmit: async () => {
        const deleted = await run(
          api.deleteResult({
            params: { uid: props.user.uid, resultId: result._id },
          }),
          // has the saved event logs
          [["getUser", props.user.uid]],
        );
        if (deleted) props.reload();
        return deleted;
      },
    });

  return (
    <div class="grid min-w-0 gap-4">
      <Show when={props.user.eventLogs.length > 0}>
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-sub">saved event logs</span>
          <For each={props.user.eventLogs}>
            {(log) => (
              <Button
                to="/users/$uid/results/$resultId"
                params={{ uid: props.user.uid, resultId: log.resultId }}
                fa={{ icon: "fa-wave-square" }}
                text={`${log.slot}, ${log.wpm} wpm`}
              />
            )}
          </For>
        </div>
      </Show>
      <TypingTimeline results={props.results} />
      <div class="flex flex-wrap items-center gap-2">
        <select
          class={SELECT_CLASS}
          aria-label="mode"
          onChange={(event) => setMode(event.currentTarget.value)}
        >
          <option value="">all modes</option>
          <For each={modes()}>
            {(mode) => (
              <option value={mode} selected={mode === getMode()}>
                {mode}
              </option>
            )}
          </For>
        </select>
        <label class="flex items-center gap-2 text-sub">
          at least
          <input
            type="number"
            class="w-20"
            min={0}
            value={getMinWpm()}
            onChange={(event) =>
              setMinWpm(Number(event.currentTarget.value) || 0)
            }
          />
          wpm
        </label>
        <span class="ml-auto text-sub">
          {shown().length} of {props.results.length} loaded
        </span>
      </div>
      <DataTable
        rows={shown()}
        empty="No results."
        columns={[
          {
            ...sortable("date", "timestamp"),
            cell: (it) => <Time value={it.timestamp} />,
          },
          {
            ...sortable("wpm", "wpm"),
            cell: (it) => (
              <span class={it.isPb ? "text-main" : ""}>{it.wpm}</span>
            ),
          },
          { ...sortable("raw", "rawWpm"), cell: (it) => it.rawWpm },
          { ...sortable("acc", "acc"), cell: (it) => `${it.acc}%` },
          {
            ...sortable("con", "consistency"),
            cell: (it) => `${it.consistency}%`,
          },
          {
            name: "mode",
            class: "whitespace-nowrap",
            cell: (it) => `${modeOf(it)} ${it.language ?? "english"}`,
          },
          {
            name: "options",
            cell: (it) =>
              [
                it.difficulty ?? "",
                it.punctuation ? "punctuation" : "",
                it.numbers ? "numbers" : "",
                it.lazyMode ? "lazy" : "",
                it.blindMode ? "blind" : "",
                it.bailedOut ? "bailed out" : "",
                ...(it.funbox ?? []),
              ]
                .filter((option) => option)
                .join(", "),
          },
          {
            name: "",
            class: "min-w-22 text-right whitespace-nowrap",
            cell: (it) => (
              <>
                <Show when={withLog().has(it._id)}>
                  <span class="text-main" title="has an event log">
                    <i class="fas fa-wave-square" />
                  </span>
                </Show>
                <Button
                  to="/users/$uid/results/$resultId"
                  params={{ uid: props.user.uid, resultId: it._id }}
                  variant="text"
                  fa={{ icon: "fa-chart-line", fixedWidth: true }}
                  balloon={{ text: "inspect", position: "left" }}
                />
                <Show when={can("deleteResult")}>
                  <Button
                    variant="text"
                    fa={{ icon: "fa-trash", fixedWidth: true }}
                    balloon={{ text: "delete", position: "left" }}
                    onClick={() => remove(it)}
                  />
                </Show>
              </>
            ),
          },
        ]}
      />
    </div>
  );
}
