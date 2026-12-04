import type { PollingQuantumCandidate } from "./types";

export const POLLING_QUANTUM_CANDIDATES: readonly PollingQuantumCandidate[] = [
  "0.1",
  "0.5",
  "1",
  "2",
  "4",
  "8",
  "16.7",
];

const QUANTUM_VALUES: Record<
  PollingQuantumCandidate,
  { q: number; tol: number }
> = {
  "0.1": { q: 0.1, tol: 0.051 },
  "0.5": { q: 0.5, tol: 0.06 },
  "1": { q: 1, tol: 0.08 },
  "2": { q: 2, tol: 0.16 },
  "4": { q: 4, tol: 0.25 },
  "8": { q: 8, tol: 0.25 },
  "16.7": { q: 1000 / 60, tol: 0.35 },
};

const MIN_POLLING_SAMPLES = 5;
const POLLING_MATCH_THRESHOLD = 0.85;

/** Rounds a finite number to 0.1 ms precision without negative zero. */
export function round1(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Rounds a finite number to 2 decimal places without negative zero. */
export function round2(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Computes the median of a numeric array, or null if empty. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? null;
  }
  const lo = sorted[mid - 1];
  const hi = sorted[mid];
  if (lo === undefined || hi === undefined) {
    return null;
  }
  return (lo + hi) / 2;
}

/**
 * Linear-interpolation percentile in [0, 1] over a numeric array.
 * Returns null if values is empty.
 */
export function percentile(
  values: readonly number[],
  p: number,
): number | null {
  if (values.length === 0) {
    return null;
  }
  const clamped = Math.min(1, Math.max(0, p));
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 1) {
    return sorted[0] ?? null;
  }
  const idx = clamped * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const loVal = sorted[lo];
  const hiVal = sorted[hi];
  if (loVal === undefined || hiVal === undefined) {
    return null;
  }
  if (lo === hi) {
    return loVal;
  }
  return loVal + (hiVal - loVal) * (idx - lo);
}

export function createEmptyPollingHits(): Record<
  PollingQuantumCandidate,
  number
> {
  return {
    "0.1": 0,
    "0.5": 0,
    "1": 0,
    "2": 0,
    "4": 0,
    "8": 0,
    "16.7": 0,
  };
}

/** Records one positive IKI observation into a mergeable polling-quantum hit counter. */
export function recordPollingSample(
  hits: Record<PollingQuantumCandidate, number>,
  ikiMs: number,
): boolean {
  if (!Number.isFinite(ikiMs) || ikiMs <= 0) {
    return false;
  }
  for (const key of POLLING_QUANTUM_CANDIDATES) {
    const { q, tol } = QUANTUM_VALUES[key];
    const ratio = ikiMs / q;
    const dist = Math.abs(ratio - Math.round(ratio)) * q;
    if (dist <= tol) {
      hits[key] += 1;
    }
  }
  return true;
}

/**
 * Estimates the dominant timer/USB polling quantum (ms) from mergeable hit counts.
 * Returns the coarsest candidate quantum matching >= 85% of positive IKI samples.
 */
export function estimatePollingQuantumFromHits(
  samples: number,
  hits: Record<PollingQuantumCandidate, number>,
): number | null {
  if (samples < MIN_POLLING_SAMPLES) {
    return null;
  }
  for (let i = POLLING_QUANTUM_CANDIDATES.length - 1; i >= 0; i -= 1) {
    const key = POLLING_QUANTUM_CANDIDATES[i];
    if (key === undefined) {
      continue;
    }
    if (hits[key] / samples >= POLLING_MATCH_THRESHOLD) {
      return Number(key);
    }
  }
  return 0.1;
}

/** Estimates polling quantum directly from an array of IKI values (ms). */
export function estimatePollingQuantum(ikis: readonly number[]): number | null {
  const hits = createEmptyPollingHits();
  let samples = 0;
  for (const iki of ikis) {
    if (recordPollingSample(hits, iki)) {
      samples += 1;
    }
  }
  return estimatePollingQuantumFromHits(samples, hits);
}
