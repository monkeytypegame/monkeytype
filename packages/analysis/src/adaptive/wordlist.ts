import { SPACE_TOKEN } from "../align";
import type { OverallDiagnostics } from "../types";
import {
  DEFAULT_ADAPTIVE_POLICY,
  type AdaptivePolicyConfig,
  type AdaptiveTarget,
  type Rng,
} from "./policy";

export type WordlistIndex = {
  words: readonly string[];
  /** wordLength -> word indices. */
  byLength: ReadonlyMap<number, readonly number[]>;
  /** transition -> wordLength -> word indices (intra-word bigrams plus "␣c" / "c␣" boundaries). */
  byTransition: ReadonlyMap<string, ReadonlyMap<number, readonly number[]>>;
  /** transition -> distinct candidate words across all lengths. */
  poolSize: ReadonlyMap<string, number>;
};

/** Transitions a word contributes when typed: bigrams plus word-start and word-end boundaries. */
export function wordTransitions(word: string): Set<string> {
  const out = new Set<string>();
  // UTF-16 indexing, matching align.ts's per-character target walk
  if (word.length === 0) return out;
  out.add(SPACE_TOKEN + word.charAt(0));
  out.add(word.charAt(word.length - 1) + SPACE_TOKEN);
  for (let i = 0; i + 1 < word.length; i += 1) {
    out.add(word.charAt(i) + word.charAt(i + 1));
  }
  return out;
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list === undefined) map.set(key, [value]);
  else list.push(value);
}

/** Build once per language/goal load; per-word picks are then O(1). */
export function buildWordlistIndex(words: readonly string[]): WordlistIndex {
  const byLength = new Map<number, number[]>();
  const byTransition = new Map<string, Map<number, number[]>>();
  const poolSize = new Map<string, number>();

  words.forEach((word, i) => {
    const len = word.length;
    if (len === 0) return;
    push(byLength, len, i);
    for (const tr of wordTransitions(word)) {
      let lens = byTransition.get(tr);
      if (lens === undefined) {
        lens = new Map<number, number[]>();
        byTransition.set(tr, lens);
      }
      push(lens, len, i);
      poolSize.set(tr, (poolSize.get(tr) ?? 0) + 1);
    }
  });

  return { words, byLength, byTransition, poolSize };
}

export function minPoolSizeFor(
  index: WordlistIndex,
  policy: AdaptivePolicyConfig = DEFAULT_ADAPTIVE_POLICY,
): number {
  return index.words.length >= policy.largeWordlistThreshold
    ? policy.minPoolSizeLarge
    : policy.minPoolSizeSmall;
}

export type SelectTargetsOptions = {
  policy?: AdaptivePolicyConfig;
  rng?: Rng;
  /** Holdout seam (Phase 3 crossover); unused in Draft 1. */
  excludedTargets?: ReadonlySet<string>;
};

/**
 * Picks up to maxTargets bottlenecks, sampled without replacement by
 * estimatedWpmGain plus an exploration bonus for low-confidence transitions.
 * Transitions with fewer than minPoolSize candidate words are skipped.
 * Returns [] when fewer than minTargets qualify.
 */
export function selectTargets(
  diagnostics: OverallDiagnostics,
  index: WordlistIndex,
  options: SelectTargetsOptions = {},
): AdaptiveTarget[] {
  const policy = options.policy ?? DEFAULT_ADAPTIVE_POLICY;
  const rng = options.rng ?? Math.random;
  const minPool = minPoolSizeFor(index, policy);

  const candidates: AdaptiveTarget[] = [];
  for (const b of diagnostics.bottlenecks) {
    if (options.excludedTargets?.has(b.transition) === true) continue;
    if ((index.poolSize.get(b.transition) ?? 0) < minPool) continue;
    const weight =
      Math.max(0, b.estimatedWpmGain) +
      (b.confidence === "low" ? policy.sparsePairExplorationWeight : 0);
    if (weight > 0) candidates.push({ transition: b.transition, weight });
  }
  if (candidates.length < policy.minTargets) return [];

  const picked: AdaptiveTarget[] = [];
  while (picked.length < policy.maxTargets && candidates.length > 0) {
    picked.push(...candidates.splice(weightedIndex(candidates, rng), 1));
  }
  return picked;
}

function weightedIndex(items: readonly AdaptiveTarget[], rng: Rng): number {
  let total = 0;
  for (const it of items) total += it.weight;
  let r = rng() * total;
  for (let i = 0; i < items.length; i += 1) {
    r -= items[i]?.weight ?? 0;
    if (r < 0) return i;
  }
  return items.length - 1;
}

export type WordPicker = {
  /** Next word (timed-mode streaming). */
  nextWord: () => string;
  /** `count` words (fixed-word mode); shares the anti-repeat window with nextWord. */
  pickText: (count: number) => string[];
};

export type WordPickerOptions = {
  index: WordlistIndex;
  /** Per-word roll probability; 0 for "probe" / "free". */
  p: number;
  targets?: readonly AdaptiveTarget[];
  antiRepeatWindow?: number;
  rng?: Rng;
};

const MAX_TRIES = 8;

/**
 * Stealth per-word picker. Each word: draw a length from the wordlist's own
 * length distribution, then with probability `p` take a word of that length
 * containing a weighted target, else (or if that pool is empty/exhausted by
 * anti-repeat) a uniform word of the same length. Length distribution is
 * identical for any `p`, keeping every test leaderboard-comparable.
 */
export function createWordPicker(options: WordPickerOptions): WordPicker {
  const { index } = options;
  const words = index.words;
  const rng = options.rng ?? Math.random;
  const targets = options.targets ?? [];
  const p = targets.length > 0 ? options.p : 0;
  const window =
    options.antiRepeatWindow ?? DEFAULT_ADAPTIVE_POLICY.antiRepeatWindow;
  if (index.byLength.size === 0) {
    throw new Error("createWordPicker: empty wordlist");
  }

  const recent: number[] = [];
  const recentCount = new Map<number, number>();
  const draw = (pool: readonly number[]): number =>
    pool[Math.floor(rng() * pool.length)] ?? 0;

  // Rejection sampling, then a scan from a random offset: at most `window`
  // pool words are recent, so the scan ends within window + 1 steps (O(1)).
  const sampleFresh = (pool: readonly number[]): number | null => {
    for (let t = 0; t < MAX_TRIES; t += 1) {
      const w = draw(pool);
      if (!recentCount.has(w)) return w;
    }
    const start = Math.floor(rng() * pool.length);
    const steps = Math.min(pool.length, window + 1);
    for (let k = 0; k < steps; k += 1) {
      const w = pool[(start + k) % pool.length] ?? 0;
      if (!recentCount.has(w)) return w;
    }
    return null;
  };

  const remember = (w: number): void => {
    recent.push(w);
    recentCount.set(w, (recentCount.get(w) ?? 0) + 1);
    if (recent.length <= window) return;
    const old = recent.shift() ?? 0;
    const c = (recentCount.get(old) ?? 1) - 1;
    if (c === 0) recentCount.delete(old);
    else recentCount.set(old, c);
  };

  const nextWord = (): string => {
    // uniform draw over non-empty words = baseline length distribution
    let word = Math.floor(rng() * words.length);
    while ((words[word] ?? "").length === 0) {
      word = Math.floor(rng() * words.length);
    }
    const len = (words[word] ?? "").length;
    let chosen: number | null = null;
    if (p > 0 && rng() < p) {
      const target = targets[weightedIndex(targets, rng)];
      const pool =
        target && index.byTransition.get(target.transition)?.get(len);
      if (pool) chosen = sampleFresh(pool);
    }
    if (chosen === null && recentCount.has(word)) {
      chosen = sampleFresh(index.byLength.get(len) ?? [word]);
    }
    if (chosen !== null) word = chosen;
    if (window > 0) remember(word);
    return words[word] ?? "";
  };

  return {
    nextWord,
    pickText: (count) => Array.from({ length: count }, nextWord),
  };
}
