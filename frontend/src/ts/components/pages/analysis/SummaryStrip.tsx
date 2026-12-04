import type { OverallDiagnostics } from "@monkeytype/analysis";

import { JSXElement, Show } from "solid-js";

import type { LocalGoal } from "../../../analysis/goals";

import { cn } from "../../../utils/cn";
import { Fa } from "../../common/Fa";

type SummaryStripProps = {
  diagnostics: OverallDiagnostics;
  activeGoal: LocalGoal | null;
};

function formatPercent(ratio: number | null): string {
  if (ratio === null || !Number.isFinite(ratio)) return "—";
  return `${(ratio * 100).toFixed(1)}%`;
}

function formatQuantumHz(quantumMs: number | null): string {
  if (quantumMs === null || quantumMs <= 0) return "";
  const hz = Math.round(1000 / quantumMs);
  return `~${hz} Hz`;
}

export function SummaryStrip(props: SummaryStripProps): JSXElement {
  const totalTests = (): number =>
    props.diagnostics.completedTests + props.diagnostics.abortedTests;

  const isCoarseQuantum = (): boolean =>
    props.diagnostics.estimatedPollingQuantumMs !== null &&
    props.diagnostics.estimatedPollingQuantumMs >= 8;

  const intraPct = (): number =>
    Math.round(props.diagnostics.intraWordShare * 1000) / 10;
  const boundaryPct = (): number =>
    Math.round(props.diagnostics.wordBoundaryShare * 1000) / 10;

  return (
    <section class="grid grid-cols-2 gap-3 lg:grid-cols-6">
      <div class="flex flex-col gap-1 rounded bg-sub-alt p-3.5">
        <span class="text-xs text-sub">Tests captured</span>
        <div class="flex items-baseline gap-2">
          <span class="text-2xl font-semibold text-main">{totalTests()}</span>
          <span
            class={cn(
              "rounded px-1.5 py-0.5 text-[0.65rem] uppercase",
              props.diagnostics.overallConfidence === "high"
                ? "bg-main/15 text-main"
                : props.diagnostics.overallConfidence === "medium"
                  ? "bg-text/10 text-text"
                  : "bg-sub/20 text-sub",
            )}
          >
            {props.diagnostics.overallConfidence} conf
          </span>
        </div>
        <span class="text-xs text-sub">
          {props.diagnostics.completedTests} completed ·{" "}
          {props.diagnostics.abortedTests} aborted
        </span>
      </div>

      <div class="flex flex-col gap-1 rounded bg-sub-alt p-3.5">
        <span class="text-xs text-sub">Total keystrokes</span>
        <span class="text-2xl font-semibold text-text">
          {props.diagnostics.totalKeystrokes.toLocaleString()}
        </span>
        <span class="text-xs text-sub">
          {props.diagnostics.totalTransitions.toLocaleString()} transitions
        </span>
      </div>

      <div class="flex flex-col gap-1 rounded bg-sub-alt p-3.5">
        <span class="text-xs text-sub">Overall rollover</span>
        <span class="text-2xl font-semibold text-text">
          {formatPercent(props.diagnostics.overallRolloverRatio)}
        </span>
        <span class="text-xs text-sub">
          {props.diagnostics.meanFlightMs !== null
            ? `mean flight ${props.diagnostics.meanFlightMs.toFixed(1)} ms`
            : "needs keyup holds"}
        </span>
      </div>

      <div class="flex flex-col gap-1 rounded bg-sub-alt p-3.5">
        <span class="text-xs text-sub">Median / Trimmed WPM</span>
        <div class="flex items-baseline gap-1.5">
          <span class="text-2xl font-semibold text-main">
            {props.diagnostics.medianWpm !== null
              ? Math.round(props.diagnostics.medianWpm)
              : "—"}
          </span>
          <span class="text-sm text-sub">
            /{" "}
            {props.diagnostics.trimmedWpm !== null
              ? Math.round(props.diagnostics.trimmedWpm)
              : "—"}
          </span>
        </div>
        <span class="text-xs text-sub">
          <Show
            when={props.activeGoal?.targetWpm !== undefined}
            fallback={
              props.diagnostics.overallCeilingMs !== null
                ? `self-ceiling ${props.diagnostics.overallCeilingMs.toFixed(1)} ms`
                : "no timing data yet"
            }
          >
            target {props.activeGoal?.targetWpm} WPM
          </Show>
        </span>
      </div>

      <div class="flex flex-col gap-1 rounded bg-sub-alt p-3.5">
        <span class="text-xs text-sub">Polling quantum</span>
        <div class="flex items-baseline gap-1.5">
          <span
            class={cn(
              "text-2xl font-semibold",
              isCoarseQuantum() ? "text-error" : "text-text",
            )}
          >
            {props.diagnostics.estimatedPollingQuantumMs !== null
              ? `${props.diagnostics.estimatedPollingQuantumMs} ms`
              : "—"}
          </span>
          <span class="text-xs text-sub">
            {formatQuantumHz(props.diagnostics.estimatedPollingQuantumMs)}
          </span>
        </div>
        <Show
          when={isCoarseQuantum()}
          fallback={
            <span class="text-xs text-sub">
              {props.diagnostics.meanPreviewMs !== null
                ? `avg preview ${Math.round(props.diagnostics.meanPreviewMs)} ms`
                : "event.timeStamp grid"}
            </span>
          }
        >
          <span class="inline-flex items-center gap-1 text-xs text-error">
            <Fa icon="fa-exclamation-triangle" fixedWidth />
            <span>coarse grid (&ge;8 ms)</span>
          </span>
        </Show>
      </div>

      <div class="flex flex-col gap-1.5 rounded bg-sub-alt p-3.5">
        <span class="text-xs text-sub">Intra-word vs Boundary</span>
        <div class="flex items-baseline justify-between text-sm font-semibold">
          <span class="text-main">{intraPct().toFixed(0)}%</span>
          <span class="text-sub">{boundaryPct().toFixed(0)}%</span>
        </div>
        <div class="flex h-2 w-full overflow-hidden rounded bg-bg">
          <div
            class="h-full bg-main transition-all"
            style={{ width: `${intraPct()}%` }}
          ></div>
          <div
            class="h-full bg-sub transition-all"
            style={{ width: `${boundaryPct()}%` }}
          ></div>
        </div>
        <div class="flex justify-between text-[0.7rem] text-sub">
          <span>intra-word</span>
          <span>word-boundary</span>
        </div>
      </div>
    </section>
  );
}
