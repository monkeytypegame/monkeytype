/** Every tunable knob of the Draft 1 adaptive engine (tuned by the H1–H5 real-log audit). */
export type AdaptivePolicyConfig = {
  policyVersion: string;
  /** Per-word roll probability on "adaptive" runs (keep <= 0.45). */
  adaptiveWordProbability: number;
  /** Share of post-cold-start runs that are silent uniform "probe" runs. */
  probeCadence: number;
  /** Fewer completed tests than this for the goal = "probe". */
  coldStartCompletedTests: number;
  minTargets: number;
  maxTargets: number;
  /** Selection weight bonus (in goal-WPM units) for low-confidence, under-sampled transitions. */
  sparsePairExplorationWeight: number;
  /** Wordlists with at least this many words use minPoolSizeLarge. */
  largeWordlistThreshold: number;
  minPoolSizeLarge: number;
  minPoolSizeSmall: number;
  /** Recent words excluded from adaptive and uniform picks when possible. */
  antiRepeatWindow: number;
  sessionIdleMs: number;
  minCrossSessionMs: number;
  minCostDropRatio: number;
  minGoalWpmGain: number;
  maxMilestonesPerSession: number;
};

export const DEFAULT_ADAPTIVE_POLICY: Readonly<AdaptivePolicyConfig> =
  Object.freeze({
    policyVersion: "d1.0",
    adaptiveWordProbability: 0.4,
    probeCadence: 0.2,
    coldStartCompletedTests: 5,
    minTargets: 2,
    maxTargets: 4,
    sparsePairExplorationWeight: 0.1,
    largeWordlistThreshold: 500,
    minPoolSizeLarge: 8,
    minPoolSizeSmall: 4,
    antiRepeatWindow: 18,
    sessionIdleMs: 30 * 60 * 1000,
    minCrossSessionMs: 6 * 60 * 60 * 1000,
    minCostDropRatio: 0.1,
    minGoalWpmGain: 0.5,
    maxMilestonesPerSession: 1,
  });

/** A selected target transition with its relative pick weight. */
export type AdaptiveTarget = { transition: string; weight: number };

export type Rng = () => number;
