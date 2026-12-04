import type { Language } from "@monkeytype/schemas/languages";

import {
  attribute,
  collapseWindowedStats,
  createEmptyStats,
  type OverallDiagnostics,
  type RawLogV1_1,
  type WindowedStats,
} from "@monkeytype/analysis";
import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  JSXElement,
  onMount,
} from "solid-js";

import {
  ensureGoalsInitialized,
  getActiveGoal,
  getActiveGoalId,
  setActiveGoalId,
  toGoalSpec,
} from "../../../analysis/goals";
import {
  analysisStorage,
  getAnalysisStorageRevision,
  type LogFilter,
  type StorageSummary,
} from "../../../analysis/storage";
import { cloudSync } from "../../../analysis/sync";
import { isAuthenticated } from "../../../auth/state";
import { getConfig } from "../../../config/store";
import * as JSONData from "../../../utils/json-data";
import * as Misc from "../../../utils/misc";
import { BottlenecksTable } from "./BottlenecksTable";
import { CloudSyncBar } from "./CloudSyncBar";
import { CloudSyncConsentBanner } from "./CloudSyncConsentBanner";
import { GoalBar } from "./GoalBar";
import { LocalDataBar } from "./LocalDataBar";
import { SummaryStrip } from "./SummaryStrip";
import { TraceInspector } from "./TraceInspector";

const LOGS_PAGE_SIZE = 20;

const EMPTY_SUMMARY: StorageSummary = {
  totalLogs: 0,
  completedLogs: 0,
  abortedLogs: 0,
  totalBytes: 0,
  countsByGoal: {},
};

export function AnalysisPage(): JSXElement {
  ensureGoalsInitialized({
    mode: getConfig.mode,
    mode2: Misc.getMode2(getConfig, null),
    language: getConfig.language,
    punctuation: getConfig.punctuation,
    numbers: getConfig.numbers,
    layout: getConfig.layout,
  });

  const [logFilter, setLogFilter] = createSignal<LogFilter>("all");
  const [logPage, setLogPage] = createSignal(0);
  const [manualTick, setManualTick] = createSignal(0);

  const refreshKey = createMemo(() => ({
    rev: getAnalysisStorageRevision(),
    tick: manualTick(),
    goalId: getActiveGoalId(),
  }));

  const [summary] = createResource(
    () => ({ rev: getAnalysisStorageRevision(), tick: manualTick() }),
    async () => analysisStorage.getSummary(),
    { initialValue: EMPTY_SUMMARY },
  );

  const [cachedStats] = createResource<
    WindowedStats,
    { rev: number; tick: number; goalId: string | null }
  >(refreshKey, async ({ goalId }) => analysisStorage.getCachedStats(goalId), {
    initialValue: createEmptyStats(),
  });

  const [goalWordlist] = createResource<string[] | undefined, string | null>(
    () => getActiveGoal()?.language ?? null,
    async (lang) => {
      if (lang === null || lang === "") return undefined;
      try {
        const loaded = await JSONData.getLanguage(lang as Language);
        return loaded.words;
      } catch {
        return undefined;
      }
    },
  );

  // Reset pagination when goal or filter changes.
  createEffect(() => {
    void getActiveGoalId();
    void logFilter();
    setLogPage(0);
  });

  const logsQueryKey = createMemo(() => ({
    rev: getAnalysisStorageRevision(),
    tick: manualTick(),
    goalId: getActiveGoalId(),
    filter: logFilter(),
    page: logPage(),
  }));

  const [logsPageData] = createResource<
    { logs: RawLogV1_1[]; total: number },
    {
      rev: number;
      tick: number;
      goalId: string | null;
      filter: LogFilter;
      page: number;
    }
  >(
    logsQueryKey,
    async ({ goalId, filter, page }) =>
      analysisStorage.listLogs({
        filter,
        goalId,
        offset: page * LOGS_PAGE_SIZE,
        limit: LOGS_PAGE_SIZE,
      }),
    { initialValue: { logs: [], total: 0 } },
  );

  const activeGoal = createMemo(() => getActiveGoal());

  const collapsedStats = createMemo(() => collapseWindowedStats(cachedStats()));

  const diagnostics = createMemo<OverallDiagnostics>(() => {
    const goal = activeGoal();
    const wordlist = goalWordlist();
    return attribute(
      cachedStats(),
      goal !== null ? toGoalSpec(goal) : undefined,
      {
        wordlist,
      },
    );
  });

  const triggerReload = (): void => {
    setManualTick((n) => n + 1);
  };

  onMount(() => {
    void cloudSync.refreshCounts();
    if (isAuthenticated()) {
      void cloudSync.syncDown();
    }
  });

  return (
    <div class="content flex min-w-0 flex-col gap-5 py-2">
      <header class="flex flex-col gap-1">
        <h1 class="text-2xl font-semibold text-text">Overall Diagnostics</h1>
        <p class="text-xs text-sub">
          {isAuthenticated()
            ? "Local-first keystroke analysis across your captured tests. New logs sync automatically to your account and can be deleted anytime."
            : "Local-first keystroke analysis across your captured tests. Signed-out logs stay strictly in your browser IndexedDB until you sign in and agree."}
        </p>
      </header>

      <CloudSyncConsentBanner onResolved={triggerReload} />

      <GoalBar
        totalLogs={summary().totalLogs}
        countsByGoal={summary().countsByGoal}
      />

      <SummaryStrip diagnostics={diagnostics()} activeGoal={activeGoal()} />

      <BottlenecksTable
        bottlenecks={diagnostics().bottlenecks}
        collapsedTransitions={collapsedStats().transitions}
        usingGoalWordlist={
          activeGoal() !== null && (goalWordlist()?.length ?? 0) > 0
        }
        hasAnyLogsOverall={summary().totalLogs > 0}
        isGoalFiltered={getActiveGoalId() !== null}
        onShowAllLogs={() => setActiveGoalId(null)}
      />

      <TraceInspector
        logs={logsPageData().logs}
        totalLogs={logsPageData().total}
        page={logPage()}
        pageSize={LOGS_PAGE_SIZE}
        filter={logFilter()}
        onFilterChange={setLogFilter}
        onPageChange={setLogPage}
      />

      <CloudSyncBar onDataChanged={triggerReload} />

      <LocalDataBar summary={summary()} onDataChanged={triggerReload} />
    </div>
  );
}
