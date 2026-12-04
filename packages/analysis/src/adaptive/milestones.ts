import type { OverallDiagnostics } from "../types";
import { DEFAULT_ADAPTIVE_POLICY, type AdaptivePolicyConfig } from "./policy";

/** Per-transition snapshot the milestone detector compares against. */
export type MilestoneBaseline = Record<
  string,
  {
    effectiveCostMs: number;
    estimatedWpmGain: number;
    rawN: number;
    capturedAt: number;
  }
>;

export type Milestone = {
  transition: string;
  previousCostMs: number;
  currentCostMs: number;
  /** Fractional effectiveCostMs drop, e.g. 0.12 = 12% faster. */
  costDropRatio: number;
  /** Realized goal-WPM worth: baseline estimatedWpmGain - current estimatedWpmGain. */
  wpmGain: number;
  /** ms since the baseline entry was captured. */
  sinceMs: number;
};

/**
 * Fires at most one quiet milestone: a transition whose effectiveCostMs fell
 * >= minCostDropRatio, worth >= minGoalWpmGain, measured >= minCrossSessionMs
 * after its baseline, with non-low confidence, while the session cap allows.
 * The celebrated entry advances; unseen transitions are initialized.
 */
export function evaluateMilestones(
  diagnostics: OverallDiagnostics,
  baseline: MilestoneBaseline,
  now: number,
  sessionMilestonesShown: number,
  policy: AdaptivePolicyConfig = DEFAULT_ADAPTIVE_POLICY,
): { milestone: Milestone | null; nextBaseline: MilestoneBaseline } {
  const nextBaseline: MilestoneBaseline = { ...baseline };
  const snapshot = (b: OverallDiagnostics["bottlenecks"][number]): void => {
    nextBaseline[b.transition] = {
      effectiveCostMs: b.effectiveCostMs,
      estimatedWpmGain: b.estimatedWpmGain,
      rawN: b.rawN,
      capturedAt: now,
    };
  };

  let best: {
    milestone: Milestone;
    item: (typeof diagnostics.bottlenecks)[number];
  } | null = null;
  for (const b of diagnostics.bottlenecks) {
    const entry = baseline[b.transition];
    if (entry === undefined) {
      snapshot(b);
      continue;
    }
    if (b.confidence === "low") continue;
    if (now - entry.capturedAt < policy.minCrossSessionMs) continue;
    if (entry.effectiveCostMs <= 0) continue;
    const costDropRatio =
      (entry.effectiveCostMs - b.effectiveCostMs) / entry.effectiveCostMs;
    const wpmGain = entry.estimatedWpmGain - b.estimatedWpmGain;
    if (costDropRatio < policy.minCostDropRatio) continue;
    if (wpmGain < policy.minGoalWpmGain) continue;
    if (best === null || wpmGain > best.milestone.wpmGain) {
      best = {
        item: b,
        milestone: {
          transition: b.transition,
          previousCostMs: entry.effectiveCostMs,
          currentCostMs: b.effectiveCostMs,
          costDropRatio,
          wpmGain,
          sinceMs: now - entry.capturedAt,
        },
      };
    }
  }

  if (
    best === null ||
    sessionMilestonesShown >= policy.maxMilestonesPerSession
  ) {
    return { milestone: null, nextBaseline };
  }
  snapshot(best.item);
  return { milestone: best.milestone, nextBaseline };
}
