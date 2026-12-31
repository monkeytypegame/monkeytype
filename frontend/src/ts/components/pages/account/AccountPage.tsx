import { UPDATE_RESULT_TAGS_BATCH_MAX_RESULTS } from "@monkeytype/contracts/results";
import { Mode } from "@monkeytype/schemas/shared";
import { createMemo, createSignal, JSXElement, Show } from "solid-js";

import type { NormalizedLocalResult } from "../../../collections/results";

import { isAuthenticated } from "../../../auth/state";
import {
  createResultsQueryState,
  getResultsQueryOnce,
  useResultsLiveQuery,
} from "../../../collections/results";
import { createTrigger } from "../../../hooks/createTrigger";
import { getTags } from "../../../queries/tags";
import { showBatchEditResultTagsModal } from "../../../states/edit-result-tags";
import { hideLoaderBar, showLoaderBar } from "../../../states/loader-bar";
import { showNoticeNotification } from "../../../states/notifications";
import { filters, setFilters } from "../../../states/result-filters";
import { downloadResultsCSV } from "../../../utils/misc";
import { Advertisement } from "../../common/Advertisement";
import AsyncContent from "../../common/AsyncContent";
import { Button } from "../../common/Button";
import { Charts } from "./Charts";
import { Filters } from "./Filters";
import { MyProfile } from "./MyProfile";
import { Table } from "./Table";
import { TestStats } from "./TestStats";
import { VerifyNotice } from "./VerifyNotice";

export function AccountPage(): JSXElement {
  const [limit, setLimit] = createSignal(10);

  const [sorting, setSorting] = createSignal<{
    field: keyof NormalizedLocalResult<Mode>;
    direction: "asc" | "desc";
  }>({
    field: "timestamp",
    direction: "desc",
  });

  const queryState = createMemo(() => {
    if (!isAuthenticated()) return undefined;

    return createResultsQueryState(filters);
  });

  const [selectedResultId, setSelectedResultId] = createSignal<null | string>(
    null,
  );
  const [scrollToSelectedResult, requestScrollToSelectedResult] =
    createTrigger();
  const [isExporting, setIsExporting] = createSignal(false);

  const [isBatchEditing, setIsBatchEditing] = createSignal(false);
  const [batchSelectedIds, setBatchSelectedIds] = createSignal<
    ReadonlySet<string>
  >(new Set());
  const stopBatchEditing = (): void => {
    setIsBatchEditing(false);
    setBatchSelectedIds(new Set<string>());
  };
  const selectForBatch = (ids: Set<string>): void => {
    if (ids.size > UPDATE_RESULT_TAGS_BATCH_MAX_RESULTS) {
      showNoticeNotification(
        `You can edit the tags of up to ${UPDATE_RESULT_TAGS_BATCH_MAX_RESULTS} results at once`,
      );
      return;
    }
    setBatchSelectedIds(ids);
  };

  const resultsQuery = useResultsLiveQuery({
    queryState,
    sorting,
    limit: () => limit() + 1,
  });

  return (
    <div class="flex flex-col gap-8">
      <VerifyNotice />
      <MyProfile />

      <Advertisement id="ad-account-1" visible="sellout" />

      <Filters filters={filters} onChangeFilters={setFilters} />

      <Show
        when={resultsQuery()?.length > 0}
        fallback={
          <div class="grid h-150 place-items-center">
            <div>No data found. Check your filters.</div>
          </div>
        }
      >
        <>
          <Charts
            filters={filters}
            queryState={queryState}
            onHistoryChartClick={({ index, _id }) => {
              const newLimit = Math.ceil(index / 10) * 10;
              if (limit() < newLimit) {
                setLimit(newLimit);
              }
              setSelectedResultId(_id);
              requestScrollToSelectedResult();
            }}
          />
          <TestStats queryState={queryState} />

          <div class="grid grid-cols-3 gap-2">
            <Button
              text={isBatchEditing() ? "done editing tags" : "edit tags"}
              fa={{ icon: "fa-tags" }}
              class="w-full"
              active={isBatchEditing()}
              onClick={() => {
                if (isBatchEditing()) {
                  stopBatchEditing();
                  return;
                }
                if (getTags().length === 0) {
                  showNoticeNotification(
                    "You have no tags. You can create one in the tags section of the settings page.",
                  );
                  return;
                }
                setIsBatchEditing(true);
              }}
            />
            <Button
              text="Export CSV"
              fa={{ icon: "fa-file-csv" }}
              class="col-start-3 w-full"
              disabled={isExporting()}
              onClick={() => {
                setIsExporting(true);
                showLoaderBar();
                void getResultsQueryOnce({ queryState, sorting })
                  .then(
                    async (results) =>
                      results !== undefined &&
                      (await downloadResultsCSV(results)),
                  )
                  .finally(() => {
                    hideLoaderBar();
                    setIsExporting(false);
                  });
              }}
            />
          </div>

          <Advertisement id="ad-account-2" visible="sellout" />

          <AsyncContent collections={{ resultsQuery }}>
            {({ resultsQueryData }) => (
              <>
                <Show when={isBatchEditing()}>
                  <BatchEditBar
                    shown={resultsQueryData().slice(0, limit())}
                    selectedIds={batchSelectedIds()}
                    onSelect={selectForBatch}
                    onSaved={stopBatchEditing}
                  />
                </Show>
                <Table
                  data={resultsQueryData().slice(0, limit())}
                  onSortingChange={(val) => setSorting(val)}
                  selectedRowId={selectedResultId}
                  scrollToSelectedRow={scrollToSelectedResult}
                  selection={
                    isBatchEditing()
                      ? {
                          selectedIds: batchSelectedIds,
                          onChange: selectForBatch,
                        }
                      : undefined
                  }
                />
                <Button
                  text="load more"
                  disabled={
                    resultsQuery.isLoading ||
                    resultsQueryData().length <= limit()
                  }
                  onClick={() => setLimit((limit) => limit + 10)}
                  class="w-full text-center"
                />
              </>
            )}
          </AsyncContent>
        </>
      </Show>
    </div>
  );
}

function BatchEditBar(props: {
  shown: NormalizedLocalResult<Mode>[];
  selectedIds: ReadonlySet<string>;
  onSelect: (ids: Set<string>) => void;
  onSaved: () => void;
}): JSXElement {
  // filters or "load more" can hide selected results: only shown ones are edited
  const selected = (): NormalizedLocalResult<Mode>[] =>
    props.shown.filter((it) => props.selectedIds.has(it._id));

  return (
    <div class="flex flex-wrap items-center gap-2">
      <div class="grow text-sub">{selected().length} selected</div>
      <Button
        text="select all shown"
        fa={{ icon: "fa-check-square" }}
        onClick={() => props.onSelect(new Set(props.shown.map((it) => it._id)))}
      />
      <Button
        text="clear selection"
        fa={{ icon: "fa-times" }}
        disabled={selected().length === 0}
        onClick={() => props.onSelect(new Set())}
      />
      <Button
        text="edit tags of selected"
        fa={{ icon: "fa-tags" }}
        disabled={selected().length === 0}
        onClick={() =>
          showBatchEditResultTagsModal({
            results: selected().map((it) => ({ _id: it._id, tags: it.tags })),
            onSaved: () => props.onSaved(),
          })
        }
      />
    </div>
  );
}
