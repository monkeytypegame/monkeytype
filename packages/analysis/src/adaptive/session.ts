import type {
  AdaptiveKind,
  AdaptiveTestMeta,
  OverallDiagnostics,
} from "../types";
import {
  DEFAULT_ADAPTIVE_POLICY,
  type AdaptivePolicyConfig,
  type AdaptiveTarget,
  type Rng,
} from "./policy";
import { selectTargets, type WordlistIndex } from "./wordlist";

/** Locked per-goal run parameters; Tab restarts re-sample words with the same lock. */
export type AdaptiveLock = {
  kind: AdaptiveKind;
  /** Exact per-word roll probability (0 for "probe"). */
  p: number;
  policyVersion: string;
  targets: AdaptiveTarget[];
};

/** Pure, JSON-serializable session state (safe for memory or sessionStorage). */
export type AdaptiveSessionState = {
  goalKey: string | null;
  lock: AdaptiveLock | null;
  lastActivityAt: number;
};

export const INITIAL_ADAPTIVE_SESSION: Readonly<AdaptiveSessionState> =
  Object.freeze({ goalKey: null, lock: null, lastActivityAt: 0 });

/** Stable key for goal + mode/mode2/language (+ any extra discriminators the caller passes). */
export function makeGoalKey(parts: {
  goalId?: string;
  mode: string;
  mode2: string | number;
  language: string;
}): string {
  return [parts.goalId ?? "", parts.mode, String(parts.mode2), parts.language]
    .map(encodeURIComponent)
    .join("|");
}

export type ResolveSessionInput = {
  goalKey: string;
  now: number;
  diagnostics: OverallDiagnostics;
  index: WordlistIndex;
  policy?: AdaptivePolicyConfig;
  rng?: Rng;
  excludedTargets?: ReadonlySet<string>;
};

/**
 * Returns the active lock for the next test (new or restarted). Keeps the
 * existing lock for the same goal unless the session idled out; rolls a fresh
 * one otherwise. Call on every test start, including Tab restarts.
 */
export function resolveSession(
  state: AdaptiveSessionState,
  input: ResolveSessionInput,
): { state: AdaptiveSessionState; lock: AdaptiveLock } {
  const policy = input.policy ?? DEFAULT_ADAPTIVE_POLICY;
  const stillLocked =
    state.lock !== null &&
    state.goalKey === input.goalKey &&
    input.now - state.lastActivityAt < policy.sessionIdleMs;
  const lock =
    stillLocked && state.lock !== null ? state.lock : rollLock(input, policy);
  return {
    state: { goalKey: input.goalKey, lock, lastActivityAt: input.now },
    lock,
  };
}

function rollLock(
  input: ResolveSessionInput,
  policy: AdaptivePolicyConfig,
): AdaptiveLock {
  const rng = input.rng ?? Math.random;
  const probe: AdaptiveLock = {
    kind: "probe",
    p: 0,
    policyVersion: policy.policyVersion,
    targets: [],
  };
  if (input.diagnostics.completedTests < policy.coldStartCompletedTests) {
    return probe;
  }
  if (rng() < policy.probeCadence) return probe;
  const targets = selectTargets(input.diagnostics, input.index, {
    policy,
    rng,
    excludedTargets: input.excludedTargets,
  });
  if (targets.length === 0) return probe;
  return {
    kind: "adaptive",
    p: policy.adaptiveWordProbability,
    policyVersion: policy.policyVersion,
    targets,
  };
}

/** Aborted test (Tab/Esc restart): keeps the lock so aborts can't re-roll the run kind. */
export function onTestAborted(
  state: AdaptiveSessionState,
  now: number,
): AdaptiveSessionState {
  return { ...state, lastActivityAt: now };
}

/** Completed test: unlocks so the next start rolls a fresh lock. */
export function onTestCompleted(
  state: AdaptiveSessionState,
  now: number,
): AdaptiveSessionState {
  return { ...state, lock: null, lastActivityAt: now };
}

/** Metadata to stamp on RawLogV1_1.adaptive for a run under `lock`. */
export function toAdaptiveTestMeta(lock: AdaptiveLock): AdaptiveTestMeta {
  const meta: AdaptiveTestMeta = {
    kind: lock.kind,
    policyVersion: lock.policyVersion,
    p: lock.p,
  };
  if (lock.targets.length > 0) {
    meta.targets = lock.targets.map((t) => t.transition);
  }
  return meta;
}
