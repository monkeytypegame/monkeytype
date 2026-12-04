import type {
  AttributeOptions,
  BiomechanicalClass,
  BottleneckItem,
  ClassificationSource,
  CollapsedTransitionStats,
  ConfidenceLevel,
  GoalSpec,
  OverallDiagnostics,
  WindowedStats,
} from "./types";
import { makeTransitionKey, SPACE_TOKEN } from "./align";
import { median, percentile, round2 } from "./math";
import { collapseWindowedStats } from "./stats";

type Hand = "L" | "R";
type Finger = "L4" | "L3" | "L2" | "L1" | "R1" | "R2" | "R3" | "R4";

type KeyGeo = {
  hand: Hand;
  finger: Finger;
};

const QWERTY_KEY_MAP: Readonly<Record<string, KeyGeo>> = {
  // Left pinky
  "`": { hand: "L", finger: "L4" },
  "~": { hand: "L", finger: "L4" },
  "1": { hand: "L", finger: "L4" },
  "!": { hand: "L", finger: "L4" },
  q: { hand: "L", finger: "L4" },
  a: { hand: "L", finger: "L4" },
  z: { hand: "L", finger: "L4" },
  // Left ring
  "2": { hand: "L", finger: "L3" },
  "@": { hand: "L", finger: "L3" },
  w: { hand: "L", finger: "L3" },
  s: { hand: "L", finger: "L3" },
  x: { hand: "L", finger: "L3" },
  // Left middle
  "3": { hand: "L", finger: "L2" },
  "#": { hand: "L", finger: "L2" },
  e: { hand: "L", finger: "L2" },
  d: { hand: "L", finger: "L2" },
  c: { hand: "L", finger: "L2" },
  // Left index
  "4": { hand: "L", finger: "L1" },
  $: { hand: "L", finger: "L1" },
  "5": { hand: "L", finger: "L1" },
  "%": { hand: "L", finger: "L1" },
  r: { hand: "L", finger: "L1" },
  t: { hand: "L", finger: "L1" },
  f: { hand: "L", finger: "L1" },
  g: { hand: "L", finger: "L1" },
  v: { hand: "L", finger: "L1" },
  b: { hand: "L", finger: "L1" },
  // Right index
  "6": { hand: "R", finger: "R1" },
  "^": { hand: "R", finger: "R1" },
  "7": { hand: "R", finger: "R1" },
  "&": { hand: "R", finger: "R1" },
  y: { hand: "R", finger: "R1" },
  u: { hand: "R", finger: "R1" },
  h: { hand: "R", finger: "R1" },
  j: { hand: "R", finger: "R1" },
  n: { hand: "R", finger: "R1" },
  m: { hand: "R", finger: "R1" },
  // Right middle
  "8": { hand: "R", finger: "R2" },
  "*": { hand: "R", finger: "R2" },
  i: { hand: "R", finger: "R2" },
  k: { hand: "R", finger: "R2" },
  ",": { hand: "R", finger: "R2" },
  "<": { hand: "R", finger: "R2" },
  // Right ring
  "9": { hand: "R", finger: "R3" },
  "(": { hand: "R", finger: "R3" },
  o: { hand: "R", finger: "R3" },
  l: { hand: "R", finger: "R3" },
  ".": { hand: "R", finger: "R3" },
  ">": { hand: "R", finger: "R3" },
  // Right pinky
  "0": { hand: "R", finger: "R4" },
  ")": { hand: "R", finger: "R4" },
  "-": { hand: "R", finger: "R4" },
  _: { hand: "R", finger: "R4" },
  "=": { hand: "R", finger: "R4" },
  "+": { hand: "R", finger: "R4" },
  p: { hand: "R", finger: "R4" },
  "[": { hand: "R", finger: "R4" },
  "{": { hand: "R", finger: "R4" },
  "]": { hand: "R", finger: "R4" },
  "}": { hand: "R", finger: "R4" },
  ";": { hand: "R", finger: "R4" },
  ":": { hand: "R", finger: "R4" },
  "'": { hand: "R", finger: "R4" },
  '"': { hand: "R", finger: "R4" },
  "/": { hand: "R", finger: "R4" },
  "?": { hand: "R", finger: "R4" },
};

const DEFAULT_CEILING_PERCENTILE = 0.1;
const DEFAULT_MIN_SAMPLES_FOR_CEILING = 3;
const DEFAULT_MIN_CLASS_TRANSITIONS = 5;
export const DEFAULT_MIN_EMPIRICAL_SAMPLES = 10;
const DEFAULT_BOTTLENECK_LIMIT = 50;
const MS_PER_CHAR_TO_WPM = 12_000; // 60_000 ms/min / 5 chars/word
const Z_90 = 1.645;

/**
 * Outcome-first biomechanical classification from a transition's own clean
 * rollover ratio and flight time (zero prescribed fingering).
 *
 * Returns null when sample counts are too sparse or the user does not exhibit
 * rollover separation, signaling callers to fall back to QWERTY geometry.
 */
export function inferEmpiricalBiomechanicalClass(
  rolloverRatio: number | null,
  meanFlightMs: number | null,
  rolloverN: number,
  flightN: number,
  options?: {
    minEmpiricalSamples?: number;
    userExhibitsRollover?: boolean;
  },
): BiomechanicalClass | null {
  const minSamples =
    options?.minEmpiricalSamples ?? DEFAULT_MIN_EMPIRICAL_SAMPLES;
  if (
    rolloverRatio === null ||
    meanFlightMs === null ||
    rolloverN < minSamples ||
    flightN < minSamples ||
    options?.userExhibitsRollover === false
  ) {
    return null;
  }

  // Empirical SFB: near-zero overlap with positive release-before-press flight gap.
  if (rolloverRatio <= 0.15 && meanFlightMs > 0) {
    return "same-finger";
  }
  // Empirical IND (independent hands/fingers): high overlap and deeply negative flight.
  if (rolloverRatio >= 0.6 && meanFlightMs <= -5) {
    return "hand-alt";
  }
  // Empirical SHR (same-hand roll): intermediate overlap / partial rollover.
  return "same-hand-roll";
}

function isQwertyLayout(layout: string | null | undefined): boolean {
  if (layout === undefined || layout === null || layout === "") {
    return true;
  }
  const normalized = layout.trim().toLowerCase();
  return normalized === "qwerty" || normalized === "default";
}

/**
 * Classifies a transition key into a descriptive biomechanical class using
 * standard QWERTY geometry. Gracefully falls back to "other" for non-QWERTY
 * layouts or unmapped characters.
 */
export function classifyTransition(
  transition: string,
  isWordBoundary: boolean,
  layout?: string | null,
): BiomechanicalClass {
  if (isWordBoundary || transition.includes(SPACE_TOKEN)) {
    return "word-boundary";
  }
  if (!isQwertyLayout(layout)) {
    return "other";
  }
  const chars = Array.from(transition);
  if (chars.length !== 2) {
    return "other";
  }
  const fromChar = chars[0]?.toLowerCase();
  const toChar = chars[1]?.toLowerCase();
  if (fromChar === undefined || toChar === undefined) {
    return "other";
  }
  const fromGeo = QWERTY_KEY_MAP[fromChar];
  const toGeo = QWERTY_KEY_MAP[toChar];
  if (fromGeo === undefined || toGeo === undefined) {
    return "other";
  }
  if (fromGeo.finger === toGeo.finger) {
    return "same-finger";
  }
  if (fromGeo.hand === toGeo.hand) {
    return "same-hand-roll";
  }
  return "hand-alt";
}

/**
 * Computes normalized transition frequency shares (summing to 1) for a goal
 * wordlist, modeling uniform i.i.d. word draws separated by single spaces.
 */
export function computeWordlistFrequencies(
  words: readonly string[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  let total = 0;

  for (const rawWord of words) {
    const word = rawWord.trim();
    if (word.length === 0) {
      continue;
    }

    const first = word[0];
    const last = word[word.length - 1];
    if (first !== undefined) {
      const startKey = makeTransitionKey(" ", first);
      counts[startKey] = (counts[startKey] ?? 0) + 1;
      total += 1;
    }

    for (let i = 0; i < word.length - 1; i += 1) {
      const a = word[i];
      const b = word[i + 1];
      if (a !== undefined && b !== undefined) {
        const key = makeTransitionKey(a, b);
        counts[key] = (counts[key] ?? 0) + 1;
        total += 1;
      }
    }

    if (last !== undefined) {
      const endKey = makeTransitionKey(last, " ");
      counts[endKey] = (counts[endKey] ?? 0) + 1;
      total += 1;
    }
  }

  if (total === 0) {
    return {};
  }

  const normalized: Record<string, number> = {};
  for (const [key, count] of Object.entries(counts)) {
    normalized[key] = count / total;
  }
  return normalized;
}

function normalizeFrequencies(
  raw: Record<string, number>,
): Record<string, number> {
  let sum = 0;
  for (const val of Object.values(raw)) {
    if (Number.isFinite(val) && val > 0) {
      sum += val;
    }
  }
  if (sum <= 0) {
    return {};
  }
  const out: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (Number.isFinite(val) && val > 0) {
      out[key] = val / sum;
    }
  }
  return out;
}

function sampleConfidence(rawN: number): ConfidenceLevel {
  if (rawN < 5) return "low";
  if (rawN < 20) return "medium";
  return "high";
}

function overallConfidenceForTests(totalTests: number): ConfidenceLevel {
  if (totalTests < 5) return "low";
  if (totalTests < 20) return "medium";
  return "high";
}

function wpmGainFromSaving(
  avgEffectiveMsPerChar: number,
  savedMsPerChar: number,
): number {
  if (avgEffectiveMsPerChar <= 0 || savedMsPerChar <= 0) {
    return 0;
  }
  const currentWpm = MS_PER_CHAR_TO_WPM / avgEffectiveMsPerChar;
  const improvedMs = Math.max(1, avgEffectiveMsPerChar - savedMsPerChar);
  const improvedWpm = MS_PER_CHAR_TO_WPM / improvedMs;
  return Math.max(0, improvedWpm - currentWpm);
}

function computeCostStandardError(
  t: CollapsedTransitionStats,
  meanIkiMs: number,
  errorRate: number,
  meanRecoveryMs: number,
): number {
  const effectiveSamples = Math.max(1, t.rawN);

  // Estimate log-space dispersion from observed positive-IKI moments,
  // with a conservative fallback when rawN < 2.
  let sdLog = 0.45;
  if (t.rawN >= 2 && t.ikiLogN > 1) {
    const meanLog = t.sumLogIki / t.ikiLogN;
    const varLog = Math.max(0, t.sumLogIki2 / t.ikiLogN - meanLog * meanLog);
    sdLog = Math.sqrt(varLog);
    if (t.rawN < 5) {
      // Blend toward conservative prior dispersion at very small sample sizes.
      sdLog = Math.max(sdLog, 0.25);
    }
  }

  const seIkiMs = (meanIkiMs * sdLog) / Math.sqrt(effectiveSamples);
  const seErrRate = Math.sqrt(
    (errorRate * (1 - errorRate) + 0.05 / effectiveSamples) / effectiveSamples,
  );
  const seRecoveryTerm = seErrRate * meanRecoveryMs;
  return Math.hypot(seIkiMs, seRecoveryTerm);
}

/**
 * Tier 1 self-ceiling attribution (Phase 1a).
 *
 * Compares each transition's effective cost (E[IKI] + P(err) * E[recoveryMs])
 * against the user's own 10th-percentile fastest transitions in the same
 * biomechanical class, weighted by goal wordlist or empirical frequency.
 * Zero external priors, zero tokenizing/chunks, zero coaching advice.
 */
export function attribute(
  stats: WindowedStats,
  goal?: GoalSpec,
  options?: AttributeOptions,
): OverallDiagnostics {
  const collapsed = collapseWindowedStats(stats, options?.collapse);
  const layout = options?.layout !== undefined ? options.layout : goal?.layout;
  const ceilingPercentile =
    options?.ceilingPercentile ?? DEFAULT_CEILING_PERCENTILE;
  const minSamplesForCeiling =
    options?.minSamplesForCeiling ?? DEFAULT_MIN_SAMPLES_FOR_CEILING;
  const minClassTransitions =
    options?.minClassTransitions ?? DEFAULT_MIN_CLASS_TRANSITIONS;
  const minEmpiricalSamples =
    options?.minEmpiricalSamples ?? DEFAULT_MIN_EMPIRICAL_SAMPLES;
  const limit = options?.limit ?? DEFAULT_BOTTLENECK_LIMIT;

  const totalTests = collapsed.completedCount + collapsed.abortedCount;
  const entries = Object.entries(collapsed.transitions).filter(
    ([, t]) => t.n > 0,
  );

  if (entries.length === 0) {
    return {
      completedTests: collapsed.completedCount,
      abortedTests: collapsed.abortedCount,
      totalKeystrokes: collapsed.totalKeystrokes,
      totalTransitions: 0,
      overallRolloverRatio: null,
      meanFlightMs: null,
      medianWpm: null,
      trimmedWpm: null,
      meanPreviewMs:
        collapsed.meanPreviewMs !== null
          ? round2(collapsed.meanPreviewMs)
          : null,
      estimatedPollingQuantumMs: collapsed.estimatedPollingQuantumMs,
      overallConfidence: overallConfidenceForTests(totalTests),
      wordBoundaryShare: 0,
      intraWordShare: 0,
      overallCeilingMs: null,
      classCeilingsMs: {},
      bottlenecks: [],
      wordEndMedianMs: null,
      wordStartMedianMs: null,
    };
  }

  // Classify transitions (outcome-first empirical IND/SHR/SFB when sample count allows,
  // falling back to QWERTY geometry only for sparse pairs) and compute overall totals.
  type PreparedTransition = {
    transition: string;
    stats: CollapsedTransitionStats;
    bioClass: BiomechanicalClass;
    classificationSource: ClassificationSource;
    meanIkiMs: number;
    geometricMeanIkiMs: number | null;
    errorRate: number;
    meanRecoveryMs: number;
    effectiveCostMs: number;
    rolloverRatio: number | null;
    meanFlightMs: number | null;
  };

  let totalWeightedN = 0;
  let totalRawTransitions = 0;
  let totalRolloverCount = 0;
  let totalRolloverN = 0;
  let totalFlightMs = 0;
  let totalFlightN = 0;
  let maxTransitionRolloverRatio = 0;

  for (const [, t] of entries) {
    totalWeightedN += t.n;
    totalRawTransitions += t.rawN;
    totalRolloverCount += t.rolloverCount;
    totalRolloverN += t.rolloverN;
    totalFlightMs += t.sumFlightMs;
    totalFlightN += t.flightN;
    if (!t.isWordBoundary && t.rolloverN >= minEmpiricalSamples) {
      const ratio = t.rolloverCount / t.rolloverN;
      if (ratio > maxTransitionRolloverRatio) {
        maxTransitionRolloverRatio = ratio;
      }
    }
  }

  const overallRolloverRatioRaw =
    totalRolloverN > 0 ? totalRolloverCount / totalRolloverN : null;
  const userExhibitsRollover =
    (overallRolloverRatioRaw !== null && overallRolloverRatioRaw >= 0.15) ||
    maxTransitionRolloverRatio >= 0.3;

  const prepared: PreparedTransition[] = [];
  for (const [transition, t] of entries) {
    const meanIkiMs = t.sumIkiMs / t.n;
    const geometricMeanIkiMs =
      t.ikiLogN > 0 ? Math.exp(t.sumLogIki / t.ikiLogN) : null;
    const errorRate = Math.min(1, Math.max(0, t.errs / t.n));
    const meanRecoveryMs =
      t.errRecoveryN > 0 ? t.errRecoveryMs / t.errRecoveryN : 0;
    const effectiveCostMs = meanIkiMs + errorRate * meanRecoveryMs;
    const rolloverRatio =
      t.rolloverN > 0 ? t.rolloverCount / t.rolloverN : null;
    const meanFlightMs = t.flightN > 0 ? t.sumFlightMs / t.flightN : null;

    let bioClass: BiomechanicalClass;
    let classificationSource: ClassificationSource;

    if (t.isWordBoundary || transition.includes(SPACE_TOKEN)) {
      bioClass = "word-boundary";
      classificationSource = "geometry";
    } else {
      const empirical = inferEmpiricalBiomechanicalClass(
        rolloverRatio,
        meanFlightMs,
        t.rolloverN,
        t.flightN,
        { minEmpiricalSamples, userExhibitsRollover },
      );
      if (empirical !== null) {
        bioClass = empirical;
        classificationSource = "empirical";
      } else {
        bioClass = classifyTransition(transition, t.isWordBoundary, layout);
        classificationSource = bioClass === "other" ? "fallback" : "geometry";
      }
    }

    prepared.push({
      transition,
      stats: t,
      bioClass,
      classificationSource,
      meanIkiMs,
      geometricMeanIkiMs,
      errorRate,
      meanRecoveryMs,
      effectiveCostMs,
      rolloverRatio,
      meanFlightMs,
    });
  }

  // Tier 1 self-ceiling: 10th percentile of user's own E[IKI] per biomechanical class.
  const qualifiedForCeiling = prepared.filter(
    (p) => p.stats.rawN >= minSamplesForCeiling,
  );
  const ceilingPool =
    qualifiedForCeiling.length >= 3 ? qualifiedForCeiling : prepared;

  const overallCeilingMs = percentile(
    ceilingPool.map((p) => p.meanIkiMs),
    ceilingPercentile,
  );

  const byClass = new Map<BiomechanicalClass, number[]>();
  for (const item of ceilingPool) {
    const list = byClass.get(item.bioClass);
    if (list !== undefined) {
      list.push(item.meanIkiMs);
    } else {
      byClass.set(item.bioClass, [item.meanIkiMs]);
    }
  }

  const classCeilingsMs: Partial<Record<BiomechanicalClass, number>> = {};
  for (const item of prepared) {
    if (classCeilingsMs[item.bioClass] !== undefined) {
      continue;
    }
    const classValues = byClass.get(item.bioClass);
    if (
      classValues !== undefined &&
      classValues.length >= minClassTransitions
    ) {
      const pVal = percentile(classValues, ceilingPercentile);
      if (pVal !== null) {
        classCeilingsMs[item.bioClass] = round2(pVal);
      }
    } else if (overallCeilingMs !== null) {
      classCeilingsMs[item.bioClass] = round2(overallCeilingMs);
    }
  }

  // Goal wordlist frequency map (if provided), else empirical frequency in user's logs.
  const externalFreqs =
    options?.wordlistFrequencies !== undefined
      ? normalizeFrequencies(options.wordlistFrequencies)
      : options?.wordlist !== undefined
        ? computeWordlistFrequencies(options.wordlist)
        : null;

  // Compute frequency share per transition and baseline effective ms/char.
  const shares = new Map<string, number>();
  let coveredFreqSum = 0;
  let weightedEffectiveCostSum = 0;

  for (const item of prepared) {
    const share =
      externalFreqs !== null
        ? (externalFreqs[item.transition] ?? 0)
        : totalWeightedN > 0
          ? item.stats.n / totalWeightedN
          : 0;
    shares.set(item.transition, share);
    coveredFreqSum += share;
    weightedEffectiveCostSum += share * item.effectiveCostMs;
  }

  // Fallback to empirical average cost if external wordlist didn't match observed transitions.
  let avgEffectiveMsPerChar = 0;
  if (coveredFreqSum > 0) {
    avgEffectiveMsPerChar = weightedEffectiveCostSum / coveredFreqSum;
  } else if (totalWeightedN > 0) {
    let empSum = 0;
    for (const item of prepared) {
      empSum += (item.stats.n / totalWeightedN) * item.effectiveCostMs;
    }
    avgEffectiveMsPerChar = empSum;
  }

  const boundaryMedian = (match: (key: string) => boolean): number | null => {
    const m = median(
      prepared.filter((p) => match(p.transition)).map((p) => p.meanIkiMs),
    );
    return m !== null ? round2(m) : null;
  };

  const medianTransitionMs = median(prepared.map((p) => p.effectiveCostMs));
  const medianWpm =
    medianTransitionMs !== null && medianTransitionMs > 0
      ? round2(MS_PER_CHAR_TO_WPM / medianTransitionMs)
      : null;
  const trimmedWpm =
    avgEffectiveMsPerChar > 0
      ? round2(MS_PER_CHAR_TO_WPM / avgEffectiveMsPerChar)
      : null;

  let totalWeightedSlack = 0;
  let boundaryWeightedSlack = 0;

  const items: BottleneckItem[] = [];
  for (const item of prepared) {
    const freqShare = shares.get(item.transition) ?? 0;
    const ceilingMs =
      classCeilingsMs[item.bioClass] ?? overallCeilingMs ?? item.meanIkiMs;
    const slackMs = Math.max(0, item.effectiveCostMs - ceilingMs);
    const savedMsPerChar = freqShare * slackMs;
    const msPerWordSaved = savedMsPerChar * 5;
    const estimatedWpmGain = wpmGainFromSaving(
      avgEffectiveMsPerChar,
      savedMsPerChar,
    );

    const seCostMs = computeCostStandardError(
      item.stats,
      item.meanIkiMs,
      item.errorRate,
      item.meanRecoveryMs,
    );
    const slackLow = Math.max(0, slackMs - Z_90 * seCostMs);
    const slackHigh = Math.max(0, slackMs + Z_90 * seCostMs);
    const wpmGainLow = wpmGainFromSaving(
      avgEffectiveMsPerChar,
      freqShare * slackLow,
    );
    const wpmGainHigh = wpmGainFromSaving(
      avgEffectiveMsPerChar,
      freqShare * slackHigh,
    );

    totalWeightedSlack += savedMsPerChar;
    if (item.stats.isWordBoundary) {
      boundaryWeightedSlack += savedMsPerChar;
    }

    items.push({
      transition: item.transition,
      isWordBoundary: item.stats.isWordBoundary,
      biomechanicalClass: item.bioClass,
      classificationSource: item.classificationSource,
      rawN: item.stats.rawN,
      weightedN: round2(item.stats.n),
      meanIkiMs: round2(item.meanIkiMs),
      geometricMeanIkiMs:
        item.geometricMeanIkiMs !== null
          ? round2(item.geometricMeanIkiMs)
          : null,
      errorRate: Math.round(item.errorRate * 10_000) / 10_000,
      meanRecoveryMs: round2(item.meanRecoveryMs),
      effectiveCostMs: round2(item.effectiveCostMs),
      ceilingMs: round2(ceilingMs),
      slackMs: round2(slackMs),
      frequencyShare: Math.round(freqShare * 100_000) / 100_000,
      rolloverRatio:
        item.rolloverRatio !== null
          ? Math.round(item.rolloverRatio * 10_000) / 10_000
          : null,
      meanFlightMs:
        item.meanFlightMs !== null ? round2(item.meanFlightMs) : null,
      msPerWordSaved: round2(msPerWordSaved),
      estimatedWpmGain: round2(estimatedWpmGain),
      wpmGainLow: round2(wpmGainLow),
      wpmGainHigh: round2(wpmGainHigh),
      confidence: sampleConfidence(item.stats.rawN),
    });
  }

  items.sort((a, b) => {
    if (b.estimatedWpmGain !== a.estimatedWpmGain) {
      return b.estimatedWpmGain - a.estimatedWpmGain;
    }
    if (b.slackMs !== a.slackMs) {
      return b.slackMs - a.slackMs;
    }
    return a.transition.localeCompare(b.transition);
  });

  const wordBoundaryShare =
    totalWeightedSlack > 0
      ? Math.round((boundaryWeightedSlack / totalWeightedSlack) * 10_000) /
        10_000
      : 0;
  const intraWordShare =
    totalWeightedSlack > 0
      ? Math.round((1 - wordBoundaryShare) * 10_000) / 10_000
      : 0;

  return {
    completedTests: collapsed.completedCount,
    abortedTests: collapsed.abortedCount,
    totalKeystrokes: collapsed.totalKeystrokes,
    totalTransitions: totalRawTransitions,
    overallRolloverRatio:
      totalRolloverN > 0
        ? Math.round((totalRolloverCount / totalRolloverN) * 10_000) / 10_000
        : null,
    meanFlightMs:
      totalFlightN > 0 ? round2(totalFlightMs / totalFlightN) : null,
    medianWpm,
    trimmedWpm,
    meanPreviewMs:
      collapsed.meanPreviewMs !== null ? round2(collapsed.meanPreviewMs) : null,
    estimatedPollingQuantumMs: collapsed.estimatedPollingQuantumMs,
    overallConfidence: overallConfidenceForTests(totalTests),
    wordBoundaryShare,
    intraWordShare,
    overallCeilingMs:
      overallCeilingMs !== null ? round2(overallCeilingMs) : null,
    classCeilingsMs,
    bottlenecks: items.slice(0, Math.max(0, limit)),
    wordEndMedianMs: boundaryMedian((k) => k.endsWith(SPACE_TOKEN)),
    wordStartMedianMs: boundaryMedian((k) => k.startsWith(SPACE_TOKEN)),
  };
}
