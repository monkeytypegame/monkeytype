import {
  align,
  formatTransitionChar,
  type AlignedKeystroke,
  type AlignedLog,
  type KeyEventV1_1,
  type RawLogV1_1,
} from "@monkeytype/analysis";
import { createMemo, createSignal, For, JSXElement, Show } from "solid-js";

import type { LogFilter } from "../../../analysis/storage";

import {
  formatGoalModeShort,
  formatLanguageLabel,
} from "../../../analysis/goals";
import { cn } from "../../../utils/cn";
import { Button } from "../../common/Button";

type TraceInspectorProps = {
  logs: RawLogV1_1[];
  totalLogs: number;
  page: number;
  pageSize: number;
  filter: LogFilter;
  onFilterChange: (filter: LogFilter) => void;
  onPageChange: (page: number) => void;
};

type TraceRowFilter = "all" | "errors" | "chars";

function formatTimestamp(epochMs: number): string {
  try {
    return new Date(epochMs).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return String(epochMs);
  }
}

function formatKeyDisplay(key: string): string {
  if (key === " ") return "␣";
  if (key === "\n") return "↵";
  if (key === "\t") return "→";
  return key;
}

function computeActiveModifiersByIndex(
  trace: readonly AlignedKeystroke[],
): string[][] {
  const activeIntervals: { code: string; start: number; end: number | null }[] =
    [];
  for (const ks of trace) {
    if (ks.kind === "modifier") {
      activeIntervals.push({
        code: ks.code,
        start: ks.t,
        end: ks.d !== null ? ks.t + ks.d : null,
      });
    }
  }

  return trace.map((ks) => {
    const held: string[] = [];
    for (const mod of activeIntervals) {
      if (mod.code === ks.code && mod.start === ks.t) continue;
      if (mod.start <= ks.t && (mod.end === null || mod.end >= ks.t)) {
        held.push(mod.code);
      }
    }
    return held;
  });
}

export function TraceInspector(props: TraceInspectorProps): JSXElement {
  const [selectedLogId, setSelectedLogId] = createSignal<string | null>(null);
  const [showRawJson, setShowRawJson] = createSignal(false);
  const [traceFilter, setTraceFilter] = createSignal<TraceRowFilter>("all");
  const [copiedJson, setCopiedJson] = createSignal(false);

  const selectedLog = createMemo<RawLogV1_1 | null>(() => {
    const id = selectedLogId();
    if (id === null) return null;
    return props.logs.find((l) => l.logId === id) ?? null;
  });

  const aligned = createMemo<AlignedLog | null>(() => {
    const log = selectedLog();
    if (log === null) return null;
    return align(log);
  });

  const activeModifiersPerEvent = createMemo<string[][]>(() => {
    const a = aligned();
    if (a === null) return [];
    return computeActiveModifiersByIndex(a.trace);
  });

  const filteredTrace = createMemo(() => {
    const a = aligned();
    if (a === null) return [];
    const mode = traceFilter();
    return a.trace.filter((ks) => {
      if (mode === "errors") {
        return (
          ks.error !== null ||
          ks.kind === "backspace" ||
          ks.kind === "word_delete" ||
          ks.isRecovery ||
          ks.wasDeleted
        );
      }
      if (mode === "chars") {
        return ks.kind !== "modifier";
      }
      return true;
    });
  });

  const rawJsonString = createMemo(() => {
    const log = selectedLog();
    if (log === null || !showRawJson()) return "";
    return JSON.stringify(log, null, 2);
  });

  const totalPages = (): number =>
    Math.max(1, Math.ceil(props.totalLogs / props.pageSize));

  const copyRawJson = async (): Promise<void> => {
    const log = selectedLog();
    if (log === null || typeof navigator === "undefined") return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(log, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1500);
    } catch {
      // Clipboard unavailable in restricted context.
    }
  };

  return (
    <section class="flex flex-col gap-4 rounded bg-sub-alt p-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-col gap-0.5">
          <h2 class="text-base font-semibold text-text">
            Raw Keystroke Trace Inspector
          </h2>
          <span class="text-xs text-sub">
            Click any local log to run <span class="font-mono">align()</span>{" "}
            and verify keystroke timing, rollover, modifiers, and error tags
          </span>
        </div>

        <div class="flex items-center gap-1 rounded bg-bg p-1 text-xs">
          <For
            each={
              [
                ["all", "All"],
                ["completed", "Completed"],
                ["aborted", "Aborted"],
              ] as const
            }
          >
            {([key, label]) => (
              <button
                type="button"
                class={cn(
                  "cursor-pointer rounded px-2.5 py-1 transition-colors",
                  props.filter === key
                    ? "bg-main text-bg"
                    : "text-sub hover:text-text",
                )}
                onClick={() => props.onFilterChange(key)}
              >
                {label}
              </button>
            )}
          </For>
        </div>
      </div>

      <Show
        when={props.logs.length > 0}
        fallback={
          <div class="rounded bg-bg px-4 py-6 text-center text-xs text-sub">
            No matching local logs stored yet.
          </div>
        }
      >
        <div class="flex flex-col gap-2">
          <div class="max-h-64 overflow-y-auto rounded bg-bg">
            <table class="w-full border-collapse text-left text-xs">
              <thead class="sticky top-0 bg-bg">
                <tr class="border-b border-sub-alt text-sub">
                  <th class="px-3 py-2 font-medium">Time</th>
                  <th class="px-3 py-2 font-medium">Status</th>
                  <th class="px-3 py-2 font-medium">Test</th>
                  <th class="px-3 py-2 text-right font-medium">Events</th>
                  <th class="px-3 py-2 text-right font-medium">Preview</th>
                  <th class="px-3 py-2 font-medium">Target snippet</th>
                </tr>
              </thead>
              <tbody>
                <For each={props.logs}>
                  {(log) => {
                    const isSelected = (): boolean =>
                      selectedLogId() === log.logId;
                    return (
                      <tr
                        class={cn(
                          "cursor-pointer border-b border-sub-alt/60 transition-colors",
                          isSelected()
                            ? "bg-main/15 text-text"
                            : "hover:bg-sub-alt/60",
                        )}
                        onClick={() => {
                          setSelectedLogId(isSelected() ? null : log.logId);
                          setShowRawJson(false);
                        }}
                      >
                        <td class="px-3 py-2 font-mono whitespace-nowrap text-sub">
                          {formatTimestamp(log.startedAt)}
                        </td>
                        <td class="px-3 py-2 whitespace-nowrap">
                          <span
                            class={cn(
                              "rounded px-1.5 py-0.5 text-[0.65rem] uppercase",
                              log.aborted
                                ? "bg-error/15 text-error"
                                : "bg-main/15 text-main",
                            )}
                          >
                            {log.aborted ? "aborted" : "completed"}
                          </span>
                          <Show when={log.resultId !== undefined}>
                            <span class="ml-1 rounded bg-sub-alt px-1.5 py-0.5 text-[0.65rem] text-sub">
                              saved
                            </span>
                          </Show>
                        </td>
                        <td class="px-3 py-2 whitespace-nowrap text-text">
                          {formatGoalModeShort(log.goal.mode, log.goal.mode2)}{" "}
                          <span class="text-sub">
                            {formatLanguageLabel(log.goal.language)}
                          </span>
                        </td>
                        <td class="px-3 py-2 text-right font-mono whitespace-nowrap text-text">
                          {log.events.length}
                        </td>
                        <td class="px-3 py-2 text-right font-mono whitespace-nowrap text-sub">
                          {Math.round(log.previewMs)} ms
                        </td>
                        <td class="max-w-xs truncate px-3 py-2 font-mono text-sub">
                          {log.target}
                        </td>
                      </tr>
                    );
                  }}
                </For>
              </tbody>
            </table>
          </div>

          <div class="flex items-center justify-between text-xs text-sub">
            <span>
              Showing {props.page * props.pageSize + 1}–
              {Math.min((props.page + 1) * props.pageSize, props.totalLogs)} of{" "}
              {props.totalLogs} logs
            </span>
            <div class="flex items-center gap-2">
              <Button
                variant="button"
                class="bg-bg px-2.5 py-1 text-xs"
                disabled={props.page <= 0}
                fa={{ icon: "fa-chevron-left", fixedWidth: true }}
                text="Prev"
                onClick={() => props.onPageChange(Math.max(0, props.page - 1))}
              />
              <span class="font-mono">
                {props.page + 1} / {totalPages()}
              </span>
              <Button
                variant="button"
                class="bg-bg px-2.5 py-1 text-xs"
                disabled={props.page + 1 >= totalPages()}
                text="Next"
                fa={{ icon: "fa-chevron-right", fixedWidth: true }}
                onClick={() =>
                  props.onPageChange(Math.min(totalPages() - 1, props.page + 1))
                }
              />
            </div>
          </div>
        </div>
      </Show>

      <Show
        when={
          selectedLog() !== null && aligned() !== null
            ? {
                log: selectedLog() as RawLogV1_1,
                aligned: aligned() as AlignedLog,
              }
            : false
        }
      >
        {(selected) => {
          const log = (): RawLogV1_1 => selected().log;
          const al = (): AlignedLog => selected().aligned;
          const rawEvents = (): readonly KeyEventV1_1[] => log().events;

          return (
            <div class="flex flex-col gap-3 rounded bg-bg p-4">
              <div class="flex flex-wrap items-start justify-between gap-3 border-b border-sub-alt pb-3">
                <div class="flex flex-col gap-1 text-xs">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-mono text-sm font-semibold text-main">
                      {log().logId}
                    </span>
                    <span
                      class={cn(
                        "rounded px-1.5 py-0.5 text-[0.65rem] uppercase",
                        log().aborted
                          ? "bg-error/15 text-error"
                          : "bg-main/15 text-main",
                      )}
                    >
                      {log().aborted ? "aborted" : "completed"}
                    </span>
                    <Show when={log().abortedAt !== undefined}>
                      <span class="font-mono text-sub">
                        abortedAt {log().abortedAt?.toFixed(1)} ms
                      </span>
                    </Show>
                    <Show when={log().resultId !== undefined}>
                      <span class="font-mono text-sub">
                        resultId: {log().resultId}
                      </span>
                    </Show>
                  </div>
                  <div class="flex flex-wrap gap-x-4 gap-y-1 text-sub">
                    <span>platform: {log().platform}</span>
                    <span>clock: {log().clock}</span>
                    <span>preview: {log().previewMs.toFixed(1)} ms</span>
                    <span>
                      stopOnError: {String(log().settings.stopOnError)}
                    </span>
                    <Show when={log().settings.emulatedLayout !== null}>
                      <span>layout: {log().settings.emulatedLayout}</span>
                    </Show>
                    <span>
                      errors: {al().summary.errorCount} · bs:{" "}
                      {al().summary.backspaceCount} · wordDel:{" "}
                      {al().summary.wordDeleteCount}
                    </span>
                    <span>
                      median IKI:{" "}
                      {al().summary.medianIkiMs !== null
                        ? `${al().summary.medianIkiMs?.toFixed(1)} ms`
                        : "—"}
                    </span>
                    <span>
                      rollover:{" "}
                      {al().summary.rolloverEligibleCount > 0
                        ? `${(
                            (al().summary.rolloverCount /
                              al().summary.rolloverEligibleCount) *
                            100
                          ).toFixed(0)}%`
                        : "—"}
                    </span>
                  </div>
                </div>

                <div class="flex flex-wrap items-center gap-2">
                  <div class="flex items-center gap-1 rounded bg-sub-alt p-1 text-xs">
                    <For
                      each={
                        [
                          ["all", "All"],
                          ["chars", "No mods"],
                          ["errors", "Errors/edits"],
                        ] as const
                      }
                    >
                      {([key, label]) => (
                        <button
                          type="button"
                          class={cn(
                            "cursor-pointer rounded px-2 py-0.5 transition-colors",
                            traceFilter() === key
                              ? "bg-main text-bg"
                              : "text-sub hover:text-text",
                          )}
                          onClick={() => setTraceFilter(key)}
                        >
                          {label}
                        </button>
                      )}
                    </For>
                  </div>

                  <Button
                    variant="button"
                    active={showRawJson()}
                    class="px-2.5 py-1 text-xs"
                    fa={{ icon: "fa-code", fixedWidth: true }}
                    text={showRawJson() ? "Hide JSON" : "Raw JSON"}
                    onClick={() => setShowRawJson((prev) => !prev)}
                  />
                  <Button
                    variant="text"
                    class="px-2 py-1 text-xs"
                    fa={{ icon: "fa-times", fixedWidth: true }}
                    onClick={() => setSelectedLogId(null)}
                  />
                </div>
              </div>

              <div class="rounded bg-sub-alt px-3 py-2 font-mono text-xs text-sub">
                <span class="mr-2 text-text">target:</span>
                <span class="break-all">{log().target}</span>
              </div>

              <Show when={showRawJson()}>
                <div class="flex flex-col gap-2">
                  <div class="flex items-center justify-between text-xs text-sub">
                    <span>RawLogV1_1 JSON</span>
                    <Button
                      variant="button"
                      class="px-2.5 py-1 text-xs"
                      fa={{
                        icon: copiedJson() ? "fa-check" : "fa-code",
                        fixedWidth: true,
                      }}
                      text={copiedJson() ? "Copied" : "Copy JSON"}
                      onClick={() => void copyRawJson()}
                    />
                  </div>
                  <pre class="max-h-72 overflow-auto rounded bg-sub-alt p-3 font-mono text-[0.7rem] text-text">
                    {rawJsonString()}
                  </pre>
                </div>
              </Show>

              <div class="max-h-96 overflow-auto">
                <table class="w-full border-collapse text-left font-mono text-xs">
                  <thead class="sticky top-0 bg-bg">
                    <tr class="border-b border-sub-alt text-sub">
                      <th class="px-2 py-1.5 font-medium">#</th>
                      <th class="px-2 py-1.5 text-right font-medium">t (ms)</th>
                      <th class="px-2 py-1.5 font-medium">Expected</th>
                      <th class="px-2 py-1.5 font-medium">Typed / Code</th>
                      <th class="px-2 py-1.5 text-right font-medium">IKI</th>
                      <th class="px-2 py-1.5 text-right font-medium">Hold d</th>
                      <th class="px-2 py-1.5 text-right font-medium">
                        Ovlp / Flt
                      </th>
                      <th class="px-2 py-1.5 font-medium">Modifiers</th>
                      <th class="px-2 py-1.5 font-medium">Tags</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={filteredTrace()}>
                      {(ks) => {
                        const rawEv = (): KeyEventV1_1 | undefined =>
                          rawEvents()[ks.eventIndex];
                        const mods = (): string[] =>
                          activeModifiersPerEvent()[ks.eventIndex] ?? [];

                        return (
                          <tr
                            class={cn(
                              "border-b border-sub-alt/50",
                              ks.error !== null && "bg-error/10",
                              ks.kind === "modifier" && "opacity-65",
                              ks.wasDeleted &&
                                ks.error === null &&
                                "opacity-75",
                            )}
                          >
                            <td class="px-2 py-1 text-sub">{ks.eventIndex}</td>
                            <td class="px-2 py-1 text-right text-sub">
                              {ks.t.toFixed(1)}
                            </td>
                            <td class="px-2 py-1 text-text">
                              <Show
                                when={ks.expected}
                                fallback={<span class="text-sub">—</span>}
                              >
                                {(exp) => (
                                  <span class="rounded bg-sub-alt px-1.5 py-0.5">
                                    {formatTransitionChar(exp())}
                                  </span>
                                )}
                              </Show>
                              <Show when={ks.transition !== null}>
                                <span class="ml-1.5 text-[0.65rem] text-sub">
                                  {ks.transition}
                                </span>
                              </Show>
                            </td>
                            <td class="px-2 py-1">
                              <span
                                class={cn(
                                  "rounded px-1.5 py-0.5",
                                  ks.error !== null
                                    ? "bg-error/20 text-error"
                                    : "bg-sub-alt text-text",
                                )}
                              >
                                {formatKeyDisplay(ks.key)}
                              </span>
                              <span class="ml-1.5 text-[0.65rem] text-sub">
                                {ks.code}
                              </span>
                              <Show when={rawEv()?.repeat === true}>
                                <span class="ml-1 rounded bg-sub-alt px-1 text-[0.65rem] text-main">
                                  repeat
                                </span>
                              </Show>
                            </td>
                            <td class="px-2 py-1 text-right text-text">
                              {ks.ikiMs !== null ? ks.ikiMs.toFixed(1) : "—"}
                            </td>
                            <td class="px-2 py-1 text-right">
                              <Show
                                when={ks.d !== null}
                                fallback={<span class="text-sub">null</span>}
                              >
                                <span class="text-text">
                                  {ks.d?.toFixed(1)}
                                </span>
                              </Show>
                            </td>
                            <td class="px-2 py-1 text-right text-sub">
                              <Show
                                when={
                                  ks.overlapMs !== null && ks.flightMs !== null
                                }
                                fallback="—"
                              >
                                <span
                                  class={cn(
                                    (ks.overlapMs ?? 0) > 0
                                      ? "text-main"
                                      : "text-sub",
                                  )}
                                >
                                  {ks.overlapMs?.toFixed(1)}
                                </span>{" "}
                                / {ks.flightMs?.toFixed(1)}
                              </Show>
                            </td>
                            <td class="px-2 py-1 text-[0.65rem] text-sub">
                              <Show when={mods().length > 0} fallback="—">
                                <div class="flex flex-wrap gap-1">
                                  <For each={mods()}>
                                    {(m) => (
                                      <span class="rounded bg-sub-alt px-1 py-0.5 text-text">
                                        {m}
                                      </span>
                                    )}
                                  </For>
                                </div>
                              </Show>
                            </td>
                            <td class="px-2 py-1">
                              <div class="flex flex-wrap items-center gap-1 text-[0.65rem]">
                                <Show when={ks.error !== null}>
                                  <span class="rounded bg-error px-1.5 py-0.5 text-bg">
                                    {ks.error}
                                  </span>
                                </Show>
                                <Show when={ks.omittedChar}>
                                  {(omitted) => (
                                    <span class="rounded bg-error/20 px-1.5 py-0.5 text-error">
                                      omit:{formatTransitionChar(omitted())}
                                    </span>
                                  )}
                                </Show>
                                <Show when={ks.bridgeIkiMs !== null}>
                                  <span class="rounded bg-sub-alt px-1.5 py-0.5 text-text">
                                    bridge:{ks.bridgeIkiMs?.toFixed(1)}ms
                                  </span>
                                </Show>
                                <Show when={ks.intraSwapIkiMs !== null}>
                                  <span class="rounded bg-sub-alt px-1.5 py-0.5 text-text">
                                    swap:{ks.intraSwapIkiMs?.toFixed(1)}ms
                                  </span>
                                </Show>
                                <Show when={ks.transposeCause !== null}>
                                  <span class="rounded bg-error/20 px-1.5 py-0.5 text-error">
                                    {ks.transposeCause}
                                  </span>
                                </Show>
                                <Show when={ks.errRecoveryMs !== null}>
                                  <span class="rounded bg-main/20 px-1.5 py-0.5 text-main">
                                    rec:{ks.errRecoveryMs?.toFixed(1)}ms
                                  </span>
                                </Show>
                                <Show when={ks.isRecovery}>
                                  <span class="rounded bg-sub-alt px-1 py-0.5 text-sub">
                                    recovery
                                  </span>
                                </Show>
                                <Show when={ks.wasDeleted}>
                                  <span class="rounded bg-sub-alt px-1 py-0.5 text-sub">
                                    deleted
                                  </span>
                                </Show>
                                <Show
                                  when={
                                    ks.kind === "backspace" ||
                                    ks.kind === "word_delete"
                                  }
                                >
                                  <span class="rounded bg-sub-alt px-1 py-0.5 text-text">
                                    {ks.kind}
                                  </span>
                                </Show>
                                <Show when={ks.isWordBoundary}>
                                  <span class="rounded bg-sub-alt px-1 py-0.5 text-sub">
                                    boundary
                                  </span>
                                </Show>
                              </div>
                            </td>
                          </tr>
                        );
                      }}
                    </For>
                  </tbody>
                </table>
              </div>
            </div>
          );
        }}
      </Show>
    </section>
  );
}
