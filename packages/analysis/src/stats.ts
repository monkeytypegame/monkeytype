import type {
  AccumulateOptions,
  AlignedLog,
  CollapsedStats,
  CollapsedTransitionStats,
  CollapseOptions,
  TransitionBucketStats,
  WeekBucket,
  WeekRunMeta,
  WindowedStats,
} from "./types";
import {
  createEmptyPollingHits,
  estimatePollingQuantumFromHits,
  POLLING_QUANTUM_CANDIDATES,
  recordPollingSample,
} from "./math";

export const DEFAULT_PAUSE_CUTOFF_MULTIPLE = 2.5;
export const DEFAULT_PAUSE_CUTOFF_FLOOR_MS = 250;
export const DEFAULT_PAUSE_CUTOFF_CEILING_MS = 2000;
export const DEFAULT_MAX_RECOVERY_MS = 10_000;
export const DEFAULT_DECAY_HALF_LIFE_WEEKS = 4;

const MS_PER_DAY = 86_400_000;
const MS_PER_WEEK = 7 * MS_PER_DAY;
const ISO_WEEK_RE = /^(\d{4})-W(\d{2})$/;

/** Converts a UTC epoch millisecond timestamp to an ISO-8601 week key ("YYYY-Www"). */
export function toIsoWeekKey(timestampMs: number): string {
  const src = new Date(timestampMs);
  const utc = new Date(
    Date.UTC(src.getUTCFullYear(), src.getUTCMonth(), src.getUTCDate()),
  );
  const isoDay = utc.getUTCDay() === 0 ? 7 : utc.getUTCDay();
  // Shift to nearest Thursday (ISO-8601 week-year rule).
  utc.setUTCDate(utc.getUTCDate() + 4 - isoDay);
  const isoYear = utc.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(
    ((utc.getTime() - yearStart.getTime()) / MS_PER_DAY + 1) / 7,
  );
  return `${isoYear}-W${String(weekNo).padStart(2, "0")}`;
}

function isoWeekToMondayMs(weekKey: string): number {
  const match = ISO_WEEK_RE.exec(weekKey);
  if (match === null) {
    throw new Error(`Invalid ISO week key: "${weekKey}"`);
  }
  const year = Number(match[1]);
  const week = Number(match[2]);
  // January 4 is always in ISO week 1.
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4IsoDay = jan4.getUTCDay() === 0 ? 7 : jan4.getUTCDay();
  const week1Monday = jan4.getTime() - (jan4IsoDay - 1) * MS_PER_DAY;
  return week1Monday + (week - 1) * MS_PER_WEEK;
}

/** Exact integer difference in weeks: toWeek - fromWeek (positive when toWeek is later). */
export function isoWeekDiff(fromWeek: string, toWeek: string): number {
  return Math.round(
    (isoWeekToMondayMs(toWeek) - isoWeekToMondayMs(fromWeek)) / MS_PER_WEEK,
  );
}

function createEmptyRunMeta(): WeekRunMeta {
  return {
    completedCount: 0,
    abortedCount: 0,
    totalKeystrokes: 0,
    correctChars: 0,
    totalActiveMs: 0,
    pauseFilteredActiveMs: 0,
    pausedTransitionCount: 0,
    previewMsSum: 0,
    previewMsCount: 0,
    pollingQuantumSamples: 0,
    pollingQuantumHits: createEmptyPollingHits(),
  };
}

function createEmptyTransitionStats(
  isWordBoundary: boolean,
): TransitionBucketStats {
  return {
    n: 0,
    nZeroIki: 0,
    ikiLogN: 0,
    sumLogIki: 0,
    sumLogIki2: 0,
    sumIkiMs: 0,
    rolloverCount: 0,
    rolloverN: 0,
    sumFlightMs: 0,
    flightN: 0,
    errs: 0,
    nTrans: 0,
    nOmit: 0,
    errRecoveryMs: 0,
    errRecoveryN: 0,
    isWordBoundary,
  };
}

function cloneTransitionStats(
  src: TransitionBucketStats,
): TransitionBucketStats {
  return { ...src };
}

function cloneRunMeta(src: WeekRunMeta): WeekRunMeta {
  return {
    ...src,
    pollingQuantumHits: { ...src.pollingQuantumHits },
  };
}

function mergeTransitionStats(
  a: TransitionBucketStats,
  b: TransitionBucketStats,
): TransitionBucketStats {
  return {
    n: a.n + b.n,
    nZeroIki: a.nZeroIki + b.nZeroIki,
    ikiLogN: a.ikiLogN + b.ikiLogN,
    sumLogIki: a.sumLogIki + b.sumLogIki,
    sumLogIki2: a.sumLogIki2 + b.sumLogIki2,
    sumIkiMs: a.sumIkiMs + b.sumIkiMs,
    rolloverCount: a.rolloverCount + b.rolloverCount,
    rolloverN: a.rolloverN + b.rolloverN,
    sumFlightMs: a.sumFlightMs + b.sumFlightMs,
    flightN: a.flightN + b.flightN,
    errs: a.errs + b.errs,
    nTrans: a.nTrans + b.nTrans,
    nOmit: a.nOmit + b.nOmit,
    errRecoveryMs: a.errRecoveryMs + b.errRecoveryMs,
    errRecoveryN: a.errRecoveryN + b.errRecoveryN,
    isWordBoundary: a.isWordBoundary || b.isWordBoundary,
  };
}

function mergeRunMeta(a: WeekRunMeta, b: WeekRunMeta): WeekRunMeta {
  const hits = createEmptyPollingHits();
  for (const key of POLLING_QUANTUM_CANDIDATES) {
    hits[key] = a.pollingQuantumHits[key] + b.pollingQuantumHits[key];
  }
  return {
    completedCount: a.completedCount + b.completedCount,
    abortedCount: a.abortedCount + b.abortedCount,
    totalKeystrokes: a.totalKeystrokes + b.totalKeystrokes,
    correctChars: a.correctChars + b.correctChars,
    totalActiveMs: a.totalActiveMs + b.totalActiveMs,
    pauseFilteredActiveMs: a.pauseFilteredActiveMs + b.pauseFilteredActiveMs,
    pausedTransitionCount: a.pausedTransitionCount + b.pausedTransitionCount,
    previewMsSum: a.previewMsSum + b.previewMsSum,
    previewMsCount: a.previewMsCount + b.previewMsCount,
    pollingQuantumSamples: a.pollingQuantumSamples + b.pollingQuantumSamples,
    pollingQuantumHits: hits,
  };
}

function mergeWeekBucket(a: WeekBucket, b: WeekBucket): WeekBucket {
  const keys = Array.from(
    new Set([...Object.keys(a.transitions), ...Object.keys(b.transitions)]),
  ).sort();
  const transitions: Record<string, TransitionBucketStats> = {};
  for (const key of keys) {
    const ta = a.transitions[key];
    const tb = b.transitions[key];
    if (ta !== undefined && tb !== undefined) {
      transitions[key] = mergeTransitionStats(ta, tb);
    } else if (ta !== undefined) {
      transitions[key] = cloneTransitionStats(ta);
    } else if (tb !== undefined) {
      transitions[key] = cloneTransitionStats(tb);
    }
  }
  return {
    week: a.week,
    meta: mergeRunMeta(a.meta, b.meta),
    transitions,
  };
}

/** Creates an empty WindowedStats container. */
export function createEmptyStats(): WindowedStats {
  return {
    v: "1.1",
    weeks: {},
  };
}

/**
 * Computes the pause cutoff threshold (ms) for an aligned log:
 * clamp(medianIki * multiple, floorMs, ceilingMs).
 */
export function computePauseCutoffMs(
  medianIkiMs: number | null,
  options?: AccumulateOptions,
): number {
  const multiple =
    options?.pauseCutoffMultiple ?? DEFAULT_PAUSE_CUTOFF_MULTIPLE;
  const floorMs = options?.pauseCutoffFloorMs ?? DEFAULT_PAUSE_CUTOFF_FLOOR_MS;
  const ceilingMs =
    options?.pauseCutoffCeilingMs ?? DEFAULT_PAUSE_CUTOFF_CEILING_MS;

  if (medianIkiMs === null || medianIkiMs <= 0) {
    return ceilingMs;
  }
  return Math.min(ceilingMs, Math.max(floorMs, medianIkiMs * multiple));
}

function accumulateSingleLog(
  aligned: AlignedLog,
  options?: AccumulateOptions,
): WindowedStats {
  const week = toIsoWeekKey(aligned.startedAt);
  const pauseCutoffMs = computePauseCutoffMs(
    aligned.summary.medianIkiMs,
    options,
  );
  const maxRecoveryMs = options?.maxRecoveryMs ?? DEFAULT_MAX_RECOVERY_MS;

  const meta = createEmptyRunMeta();
  if (aligned.aborted) {
    meta.abortedCount = 1;
  } else {
    meta.completedCount = 1;
  }
  meta.correctChars = aligned.summary.correctChars;
  meta.totalActiveMs = aligned.summary.activeDurationMs;
  if (Number.isFinite(aligned.previewMs) && aligned.previewMs >= 0) {
    meta.previewMsSum = aligned.previewMs;
    meta.previewMsCount = 1;
  }

  const transitions: Record<string, TransitionBucketStats> = {};

  for (const ks of aligned.trace) {
    if (ks.kind !== "modifier") {
      meta.totalKeystrokes += 1;
      if (
        ks.ikiMs !== null &&
        ks.ikiMs > 0 &&
        recordPollingSample(meta.pollingQuantumHits, ks.ikiMs)
      ) {
        meta.pollingQuantumSamples += 1;
      }
    }

    if (ks.kind !== "char") {
      continue;
    }
    if (ks.transition === null || ks.ikiMs === null) {
      continue;
    }
    // Recovery keystrokes and rolled-back non-error chars are priced into errRecoveryMs.
    if (ks.isRecovery || (ks.wasDeleted && ks.error === null)) {
      continue;
    }

    // Pause-filter outlier IKIs before accumulating timing moments.
    if (ks.ikiMs > pauseCutoffMs) {
      meta.pausedTransitionCount += 1;
      continue;
    }

    let entry = transitions[ks.transition];
    if (entry === undefined) {
      entry = createEmptyTransitionStats(ks.isWordBoundary);
      transitions[ks.transition] = entry;
    }

    entry.n += 1;
    entry.sumIkiMs += ks.ikiMs;
    meta.pauseFilteredActiveMs += ks.ikiMs;

    // Strictly guard ikiMs > 0 before Math.log so same-poll-tick chords (ikiMs === 0)
    // can never poison moments with -Infinity or NaN.
    if (ks.ikiMs > 0) {
      const logIki = Math.log(ks.ikiMs);
      entry.ikiLogN += 1;
      entry.sumLogIki += logIki;
      entry.sumLogIki2 += logIki * logIki;
    } else if (ks.ikiMs === 0) {
      entry.nZeroIki += 1;
    }

    if (ks.overlapMs !== null) {
      entry.rolloverN += 1;
      if (ks.overlapMs > 0) {
        entry.rolloverCount += 1;
      }
    }

    if (ks.flightMs !== null) {
      entry.flightN += 1;
      entry.sumFlightMs += ks.flightMs;
    }

    if (ks.error !== null) {
      entry.errs += 1;
      if (ks.error === "transpose") {
        entry.nTrans += 1;
      } else if (ks.error === "skip" || ks.error === "skipped_space") {
        entry.nOmit += 1;
      }
      if (
        ks.errRecoveryMs !== null &&
        ks.errRecoveryMs > 0 &&
        ks.errRecoveryMs <= maxRecoveryMs
      ) {
        entry.errRecoveryMs += ks.errRecoveryMs;
        entry.errRecoveryN += 1;
        meta.pauseFilteredActiveMs += ks.errRecoveryMs;
      }
    }

    entry.isWordBoundary = entry.isWordBoundary || ks.isWordBoundary;
  }

  return {
    v: "1.1",
    weeks: {
      [week]: {
        week,
        meta,
        transitions,
      },
    },
  };
}

/**
 * Pure, associative, commutative merge of two WindowedStats instances.
 * Never mutates either input.
 */
export function mergeStats(a: WindowedStats, b: WindowedStats): WindowedStats {
  const weekKeys = Array.from(
    new Set([...Object.keys(a.weeks), ...Object.keys(b.weeks)]),
  ).sort();
  const weeks: Record<string, WeekBucket> = {};

  for (const week of weekKeys) {
    const wa = a.weeks[week];
    const wb = b.weeks[week];
    if (wa !== undefined && wb !== undefined) {
      weeks[week] = mergeWeekBucket(wa, wb);
    } else if (wa !== undefined) {
      const transitions: Record<string, TransitionBucketStats> = {};
      for (const tKey of Object.keys(wa.transitions).sort()) {
        const tVal = wa.transitions[tKey];
        if (tVal !== undefined) {
          transitions[tKey] = cloneTransitionStats(tVal);
        }
      }
      weeks[week] = {
        week: wa.week,
        meta: cloneRunMeta(wa.meta),
        transitions,
      };
    } else if (wb !== undefined) {
      const transitions: Record<string, TransitionBucketStats> = {};
      for (const tKey of Object.keys(wb.transitions).sort()) {
        const tVal = wb.transitions[tKey];
        if (tVal !== undefined) {
          transitions[tKey] = cloneTransitionStats(tVal);
        }
      }
      weeks[week] = {
        week: wb.week,
        meta: cloneRunMeta(wb.meta),
        transitions,
      };
    }
  }

  return {
    v: "1.1",
    weeks,
  };
}

/**
 * Purely accumulates one AlignedLog into an optional existing WindowedStats.
 * Does not mutate `existing`.
 */
export function accumulate(
  aligned: AlignedLog,
  existing?: WindowedStats,
  options?: AccumulateOptions,
): WindowedStats {
  const delta = accumulateSingleLog(aligned, options);
  if (existing === undefined) {
    return delta;
  }
  return mergeStats(existing, delta);
}

/**
 * Collapses ISO-week buckets into a single recency-weighted view using
 * exponential decay across weeks: weight = 0.5^(ageWeeks / halfLifeWeeks).
 * Unweighted sample counts (rawN, rawErrs) and run totals are preserved for
 * confidence estimation and summary display.
 */
export function collapseWindowedStats(
  stats: WindowedStats,
  options?: CollapseOptions,
): CollapsedStats {
  const halfLifeWeeks = options?.halfLifeWeeks ?? DEFAULT_DECAY_HALF_LIFE_WEEKS;
  const weekKeys = Object.keys(stats.weeks).sort();

  if (weekKeys.length === 0) {
    return {
      referenceWeek: options?.referenceWeek ?? null,
      halfLifeWeeks,
      completedCount: 0,
      abortedCount: 0,
      totalKeystrokes: 0,
      correctChars: 0,
      totalActiveMs: 0,
      pauseFilteredActiveMs: 0,
      pausedTransitionCount: 0,
      meanPreviewMs: null,
      estimatedPollingQuantumMs: null,
      transitions: {},
    };
  }

  const latestWeek = weekKeys[weekKeys.length - 1] ?? null;
  const referenceWeek =
    options?.referenceWeek ??
    (options?.referenceTimeMs !== undefined
      ? toIsoWeekKey(options.referenceTimeMs)
      : latestWeek);

  let completedCount = 0;
  let abortedCount = 0;
  let totalKeystrokes = 0;
  let correctChars = 0;
  let totalActiveMs = 0;
  let pauseFilteredActiveMs = 0;
  let pausedTransitionCount = 0;
  let weightedPreviewSum = 0;
  let weightedPreviewCount = 0;
  let pollingSamples = 0;
  const pollingHits = createEmptyPollingHits();

  const transitions: Record<string, CollapsedTransitionStats> = {};

  for (const weekKey of weekKeys) {
    const bucket = stats.weeks[weekKey];
    if (bucket === undefined) {
      continue;
    }

    const ageWeeks =
      referenceWeek !== null
        ? Math.max(0, isoWeekDiff(weekKey, referenceWeek))
        : 0;
    const weight =
      halfLifeWeeks > 0 ? Math.pow(0.5, ageWeeks / halfLifeWeeks) : 1;

    completedCount += bucket.meta.completedCount;
    abortedCount += bucket.meta.abortedCount;
    totalKeystrokes += bucket.meta.totalKeystrokes;
    correctChars += bucket.meta.correctChars;
    totalActiveMs += bucket.meta.totalActiveMs;
    pauseFilteredActiveMs += bucket.meta.pauseFilteredActiveMs;
    pausedTransitionCount += bucket.meta.pausedTransitionCount;

    weightedPreviewSum += bucket.meta.previewMsSum * weight;
    weightedPreviewCount += bucket.meta.previewMsCount * weight;

    pollingSamples += bucket.meta.pollingQuantumSamples;
    for (const candidate of POLLING_QUANTUM_CANDIDATES) {
      pollingHits[candidate] += bucket.meta.pollingQuantumHits[candidate];
    }

    for (const [tKey, tStats] of Object.entries(bucket.transitions)) {
      let acc = transitions[tKey];
      if (acc === undefined) {
        acc = {
          n: 0,
          nZeroIki: 0,
          ikiLogN: 0,
          sumLogIki: 0,
          sumLogIki2: 0,
          sumIkiMs: 0,
          rolloverCount: 0,
          rolloverN: 0,
          sumFlightMs: 0,
          flightN: 0,
          errs: 0,
          nTrans: 0,
          nOmit: 0,
          errRecoveryMs: 0,
          errRecoveryN: 0,
          isWordBoundary: tStats.isWordBoundary,
          rawN: 0,
          rawErrs: 0,
        };
        transitions[tKey] = acc;
      }

      acc.n += tStats.n * weight;
      acc.nZeroIki += tStats.nZeroIki * weight;
      acc.ikiLogN += tStats.ikiLogN * weight;
      acc.sumLogIki += tStats.sumLogIki * weight;
      acc.sumLogIki2 += tStats.sumLogIki2 * weight;
      acc.sumIkiMs += tStats.sumIkiMs * weight;
      acc.rolloverCount += tStats.rolloverCount * weight;
      acc.rolloverN += tStats.rolloverN * weight;
      acc.sumFlightMs += tStats.sumFlightMs * weight;
      acc.flightN += tStats.flightN * weight;
      acc.errs += tStats.errs * weight;
      acc.nTrans += tStats.nTrans * weight;
      acc.nOmit += tStats.nOmit * weight;
      acc.errRecoveryMs += tStats.errRecoveryMs * weight;
      acc.errRecoveryN += tStats.errRecoveryN * weight;
      acc.isWordBoundary = acc.isWordBoundary || tStats.isWordBoundary;
      acc.rawN += tStats.n;
      acc.rawErrs += tStats.errs;
    }
  }

  return {
    referenceWeek,
    halfLifeWeeks,
    completedCount,
    abortedCount,
    totalKeystrokes,
    correctChars,
    totalActiveMs,
    pauseFilteredActiveMs,
    pausedTransitionCount,
    meanPreviewMs:
      weightedPreviewCount > 0
        ? weightedPreviewSum / weightedPreviewCount
        : null,
    estimatedPollingQuantumMs: estimatePollingQuantumFromHits(
      pollingSamples,
      pollingHits,
    ),
    transitions,
  };
}
