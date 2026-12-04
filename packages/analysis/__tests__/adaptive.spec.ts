import { describe, expect, it } from "vitest";
import {
  attribute,
  buildWordlistIndex,
  createWordPicker,
  DEFAULT_ADAPTIVE_POLICY,
  evaluateMilestones,
  INITIAL_ADAPTIVE_SESSION,
  onTestAborted,
  onTestCompleted,
  resolveSession,
  selectTargets,
  SPACE_TOKEN,
  toAdaptiveTestMeta,
  validateRawLogV1_1,
  type BottleneckItem,
  type MilestoneBaseline,
  type OverallDiagnostics,
  type TransitionBucketStats,
  type WindowedStats,
} from "../src/index";
import { makeTestLog } from "./fixtures";

/** mulberry32 seeded rng. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 600-word synthetic list (>= 500 → large-list pool threshold), varied lengths.
const LETTERS = "etaoinshrdlucmfwypvbgkjqxz";
function makeWords(count: number, seed = 1): string[] {
  const rng = seeded(seed);
  const out = new Set<string>();
  while (out.size < count) {
    const len = 1 + Math.floor(rng() * 9);
    let w = "";
    for (let i = 0; i < len; i += 1) {
      w += LETTERS[Math.floor(Math.pow(rng(), 2) * LETTERS.length)];
    }
    out.add(w);
  }
  return [...out];
}
const WORDS = makeWords(600);
const INDEX = buildWordlistIndex(WORDS);

function bottleneck(
  transition: string,
  overrides: Partial<BottleneckItem> = {},
): BottleneckItem {
  return {
    transition,
    isWordBoundary: transition.includes(SPACE_TOKEN),
    biomechanicalClass: "other",
    classificationSource: "fallback",
    rawN: 200,
    weightedN: 200,
    meanIkiMs: 100,
    geometricMeanIkiMs: 100,
    errorRate: 0,
    meanRecoveryMs: 0,
    effectiveCostMs: 100,
    ceilingMs: 50,
    slackMs: 50,
    frequencyShare: 0.01,
    rolloverRatio: null,
    meanFlightMs: null,
    msPerWordSaved: 1,
    estimatedWpmGain: 1,
    wpmGainLow: 0.5,
    wpmGainHigh: 1.5,
    confidence: "high",
    ...overrides,
  };
}

function diagnostics(
  bottlenecks: BottleneckItem[],
  completedTests = 50,
): OverallDiagnostics {
  return {
    completedTests,
    abortedTests: 0,
    totalKeystrokes: 0,
    totalTransitions: 0,
    overallRolloverRatio: null,
    meanFlightMs: null,
    medianWpm: null,
    trimmedWpm: null,
    meanPreviewMs: null,
    estimatedPollingQuantumMs: null,
    overallConfidence: "high",
    wordBoundaryShare: 0,
    intraWordShare: 0,
    overallCeilingMs: null,
    classCeilingsMs: {},
    bottlenecks,
    wordEndMedianMs: null,
    wordStartMedianMs: null,
  };
}

function lengthHistogram(words: string[]): Map<number, number> {
  const h = new Map<number, number>();
  for (const w of words) h.set(w.length, (h.get(w.length) ?? 0) + 1);
  return h;
}

describe("buildWordlistIndex", () => {
  it("indexes intra-word bigrams and word-boundary transitions by length", () => {
    const idx = buildWordlistIndex(["the", "then", "a", "eat"]);
    expect(idx.byTransition.get("th")?.get(3)).toEqual([0]);
    expect(idx.byTransition.get("th")?.get(4)).toEqual([1]);
    expect(idx.byTransition.get(`${SPACE_TOKEN}t`)?.get(3)).toEqual([0]);
    expect(idx.byTransition.get(`e${SPACE_TOKEN}`)?.get(3)).toEqual([0]);
    expect(idx.byTransition.get(`${SPACE_TOKEN}a`)?.get(1)).toEqual([2]);
    expect(idx.byTransition.get(`a${SPACE_TOKEN}`)?.get(1)).toEqual([2]);
    expect(idx.poolSize.get("th")).toBe(2);
    expect(idx.poolSize.get(`${SPACE_TOKEN}e`)).toBe(1);
    expect(idx.byLength.get(3)).toEqual([0, 3]);
  });
});

describe("createWordPicker", () => {
  it("keeps word-length distribution parity between adaptive and probe", () => {
    const targets = [
      { transition: "th", weight: 2 },
      { transition: `${SPACE_TOKEN}e`, weight: 1 },
      { transition: `s${SPACE_TOKEN}`, weight: 1 },
    ];
    const N = 40_000;
    const adaptive = createWordPicker({
      index: INDEX,
      p: 0.4,
      targets,
      rng: seeded(11),
    }).pickText(N);
    const probe = createWordPicker({
      index: INDEX,
      p: 0,
      rng: seeded(12),
    }).pickText(N);

    const ha = lengthHistogram(adaptive);
    const hp = lengthHistogram(probe);
    let maxDelta = 0;
    for (const len of new Set([...ha.keys(), ...hp.keys()])) {
      const delta = Math.abs((ha.get(len) ?? 0) - (hp.get(len) ?? 0)) / N;
      maxDelta = Math.max(maxDelta, delta);
    }
    expect(maxDelta).toBeLessThan(0.01);

    // Adaptive really does over-sample targets.
    const share = (ws: string[]): number =>
      ws.filter((w) => w.includes("th")).length / ws.length;
    expect(share(adaptive)).toBeGreaterThan(share(probe) * 1.5);
  });

  it("enforces the anti-repeat window when the pool allows it", () => {
    const words = Array.from({ length: 40 }, (_, i) => `w${i}`);
    const picker = createWordPicker({
      index: buildWordlistIndex(words),
      p: 0,
      antiRepeatWindow: 18,
      rng: seeded(3),
    });
    const seq = picker.pickText(2_000);
    let violations = 0;
    for (let i = 0; i < seq.length; i += 1) {
      if (seq.slice(Math.max(0, i - 18), i).includes(seq[i] ?? "")) {
        violations += 1;
      }
    }
    expect(violations).toBe(0);
  });

  it("falls back to a uniform same-length word when the target pool is empty or exhausted", () => {
    // "zq" occurs only in a 4-letter word; length-2 picks must fall back.
    const words = ["zqab", "aa", "bb", "cc", "dd", "abcd", "efgh"];
    const picker = createWordPicker({
      index: buildWordlistIndex(words),
      p: 1,
      targets: [{ transition: "zq", weight: 1 }],
      antiRepeatWindow: 2, // < 3 four-letter words, so a fresh one always exists
      rng: seeded(5),
    });
    const seq = picker.pickText(3_000);
    expect(seq.every((w) => words.includes(w))).toBe(true);
    const h = lengthHistogram(seq);
    // baseline: 4/7 two-letter words, 3/7 four-letter words
    expect((h.get(2) ?? 0) / seq.length).toBeCloseTo(4 / 7, 1);
    // single-word target pool is exhausted by anti-repeat → never twice within window
    for (let i = 2; i < seq.length; i += 1) {
      expect(seq.slice(i - 2, i)).not.toContain(seq[i]);
    }
    expect(seq.filter((w) => w === "zqab").length).toBeGreaterThan(0);
  });

  it("is deterministic with an injected rng and identical for nextWord vs pickText", () => {
    const a = createWordPicker({
      index: INDEX,
      p: 0.4,
      targets: [{ transition: "th", weight: 1 }],
      rng: seeded(9),
    });
    const b = createWordPicker({
      index: INDEX,
      p: 0.4,
      targets: [{ transition: "th", weight: 1 }],
      rng: seeded(9),
    });
    const streamed = Array.from({ length: 50 }, () => a.nextWord());
    expect(b.pickText(50)).toEqual(streamed);
  });
});

describe("selectTargets", () => {
  const boundaryEnd = `e${SPACE_TOKEN}`;
  const boundaryStart = `${SPACE_TOKEN}t`;

  it("targets word-boundary transitions and respects minPoolSize", () => {
    const small = buildWordlistIndex([
      "xq",
      "the",
      "then",
      "these",
      "tea",
      "ten",
      "tie",
      "ate",
    ]);
    // small list → minPoolSizeSmall = 4; "xq" has pool 1, "th" pool 3, "␣t" pool 6, "e␣" pool 4 (the, these, tie, ate)
    const d = diagnostics([
      bottleneck("xq", { estimatedWpmGain: 10 }),
      bottleneck("th", { estimatedWpmGain: 5 }),
      bottleneck(boundaryStart, { estimatedWpmGain: 2 }),
      bottleneck(boundaryEnd, { estimatedWpmGain: 1 }),
    ]);
    const picked = selectTargets(d, small, { rng: seeded(1) }).map(
      (t) => t.transition,
    );
    expect(picked.sort()).toEqual([boundaryStart, boundaryEnd].sort());
  });

  it("returns [] when fewer than minTargets qualify", () => {
    const d = diagnostics([bottleneck("th", { estimatedWpmGain: 2 })]);
    expect(selectTargets(d, INDEX, { rng: seeded(1) })).toEqual([]);
  });

  it("respects excludedTargets and caps at maxTargets", () => {
    const d = diagnostics(
      ["ee", "et", "te", "ea", "ta", "at"].map((t) => bottleneck(t)),
    );
    for (let s = 0; s < 50; s += 1) {
      const picked = selectTargets(d, INDEX, {
        rng: seeded(s),
        excludedTargets: new Set(["ee", "et"]),
      });
      expect(picked.length).toBe(DEFAULT_ADAPTIVE_POLICY.maxTargets);
      expect(
        picked.some((t) => t.transition === "ee" || t.transition === "et"),
      ).toBe(false);
    }
  });

  it("gives low-confidence zero-gain pairs an exploration weight", () => {
    const d = diagnostics([
      bottleneck("et", { estimatedWpmGain: 0, confidence: "low" }),
      bottleneck("te", { estimatedWpmGain: 0, confidence: "high" }),
      bottleneck("ea", { estimatedWpmGain: 1 }),
    ]);
    const picked = selectTargets(d, INDEX, { rng: seeded(2) }).map(
      (t) => t.transition,
    );
    expect(picked.sort()).toEqual(["ea", "et"]);
  });
});

describe("adaptive session state machine", () => {
  const goalKey = "g|time|30|english";
  const d = diagnostics(["ee", "et", "te", "ea"].map((t) => bottleneck(t)));
  const base = { goalKey, diagnostics: d, index: INDEX };

  it("uses probe during cold start", () => {
    for (let s = 0; s < 20; s += 1) {
      const { lock } = resolveSession(INITIAL_ADAPTIVE_SESSION, {
        ...base,
        diagnostics: diagnostics(d.bottlenecks, 4),
        now: 1000,
        rng: seeded(s),
      });
      expect(lock).toMatchObject({ kind: "probe", p: 0, targets: [] });
    }
  });

  it("stays locked across arbitrary aborts and unlocks on completion", () => {
    const rng = seeded(42);
    let now = 1_000;
    let r = resolveSession(INITIAL_ADAPTIVE_SESSION, { ...base, now, rng });
    const first = r.lock;
    for (let i = 0; i < 200; i += 1) {
      now += 20_000;
      const state = onTestAborted(r.state, now);
      r = resolveSession(state, { ...base, now: now + 10, rng });
      expect(r.lock).toBe(first);
    }
    // completion → next start re-rolls; over many completions both kinds appear
    const kinds = new Set<string>();
    for (let i = 0; i < 100; i += 1) {
      now += 60_000;
      const state = onTestCompleted(r.state, now);
      expect(state.lock).toBeNull();
      r = resolveSession(state, { ...base, now: now + 10, rng });
      kinds.add(r.lock.kind);
    }
    expect(kinds).toEqual(new Set(["adaptive", "probe"]));
  });

  it("unlocks on goal change and after 30 min idle, not before", () => {
    const rng = seeded(7);
    const r = resolveSession(INITIAL_ADAPTIVE_SESSION, {
      ...base,
      now: 0,
      rng,
    });
    const idle = DEFAULT_ADAPTIVE_POLICY.sessionIdleMs;
    expect(resolveSession(r.state, { ...base, now: idle - 1, rng }).lock).toBe(
      r.lock,
    );
    expect(resolveSession(r.state, { ...base, now: idle, rng }).lock).not.toBe(
      r.lock,
    );
    const other = resolveSession(r.state, {
      ...base,
      goalKey: "g|words|50|english",
      now: 10,
      rng,
    });
    expect(other.lock).not.toBe(r.lock);
    expect(other.state.goalKey).toBe("g|words|50|english");
  });

  it("state is JSON-serializable and adaptive locks carry policy p and targets", () => {
    let adaptiveSeen = false;
    for (let s = 0; s < 30; s += 1) {
      const r = resolveSession(INITIAL_ADAPTIVE_SESSION, {
        ...base,
        now: 5,
        rng: seeded(s),
      });
      // oxlint-disable-next-line unicorn/prefer-structured-clone -- asserting JSON round-trip
      expect(JSON.parse(JSON.stringify(r.state))).toEqual(r.state);
      if (r.lock.kind === "adaptive") {
        adaptiveSeen = true;
        expect(r.lock.p).toBe(0.4);
        expect(r.lock.targets.length).toBeGreaterThanOrEqual(2);
        expect(r.lock.targets.length).toBeLessThanOrEqual(4);
        const meta = toAdaptiveTestMeta(r.lock);
        expect(meta).toMatchObject({
          kind: "adaptive",
          policyVersion: "d1.0",
          p: 0.4,
        });
        expect(meta.targets?.length).toBe(r.lock.targets.length);
      }
    }
    expect(adaptiveSeen).toBe(true);
  });
});

describe("evaluateMilestones", () => {
  const H = 60 * 60 * 1000;
  const baseline: MilestoneBaseline = {
    th: { effectiveCostMs: 150, estimatedWpmGain: 3, rawN: 100, capturedAt: 0 },
  };

  it("rejects low confidence, < 6h, and small drops", () => {
    const improved = { effectiveCostMs: 120, estimatedWpmGain: 2 };
    const cases: [BottleneckItem, number][] = [
      [bottleneck("th", { ...improved, confidence: "low" }), 7 * H],
      [bottleneck("th", improved), 5 * H],
      [bottleneck("th", { effectiveCostMs: 140, estimatedWpmGain: 2 }), 7 * H],
      [
        bottleneck("th", { effectiveCostMs: 120, estimatedWpmGain: 2.8 }),
        7 * H,
      ],
    ];
    for (const [b, now] of cases) {
      const r = evaluateMilestones(diagnostics([b]), baseline, now, 0);
      expect(r.milestone).toBeNull();
      expect(r.nextBaseline["th"]).toEqual(baseline["th"]);
    }
  });

  it("fires once per session and advances the celebrated baseline", () => {
    const d = diagnostics([
      bottleneck("th", { effectiveCostMs: 120, estimatedWpmGain: 2 }),
      bottleneck("he", { effectiveCostMs: 90, estimatedWpmGain: 1 }),
    ]);
    const r = evaluateMilestones(d, baseline, 7 * H, 0);
    expect(r.milestone).toMatchObject({
      transition: "th",
      previousCostMs: 150,
      currentCostMs: 120,
      wpmGain: 1,
    });
    expect(r.milestone?.costDropRatio).toBeCloseTo(0.2);
    expect(r.nextBaseline["th"]).toEqual({
      effectiveCostMs: 120,
      estimatedWpmGain: 2,
      rawN: 200,
      capturedAt: 7 * H,
    });
    // unseen transition initialized
    expect(r.nextBaseline["he"]?.capturedAt).toBe(7 * H);

    // advanced baseline → same diagnostics no longer fire
    expect(
      evaluateMilestones(d, r.nextBaseline, 20 * H, 0).milestone,
    ).toBeNull();
    // session cap reached → no fire, baseline not advanced
    const capped = evaluateMilestones(d, baseline, 7 * H, 1);
    expect(capped.milestone).toBeNull();
    expect(capped.nextBaseline["th"]).toEqual(baseline["th"]);
  });
});

function bucket(
  meanIki: number,
  n: number,
  isWordBoundary: boolean,
): TransitionBucketStats {
  return {
    n,
    nZeroIki: 0,
    ikiLogN: n,
    sumLogIki: Math.log(meanIki) * n,
    sumLogIki2: Math.log(meanIki) ** 2 * n,
    sumIkiMs: meanIki * n,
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

describe("attribute boundary medians", () => {
  it("derives wordEndMedianMs and wordStartMedianMs from ␣ buckets", () => {
    const S = SPACE_TOKEN;
    const stats: WindowedStats = {
      v: "1.1",
      weeks: {
        "2026-W49": {
          week: "2026-W49",
          meta: {
            completedCount: 10,
            abortedCount: 0,
            totalKeystrokes: 1000,
            correctChars: 1000,
            totalActiveMs: 60_000,
            pauseFilteredActiveMs: 60_000,
            pausedTransitionCount: 0,
            previewMsSum: 0,
            previewMsCount: 0,
            pollingQuantumSamples: 0,
            pollingQuantumHits: {
              "0.1": 0,
              "0.5": 0,
              "1": 0,
              "2": 0,
              "4": 0,
              "8": 0,
              "16.7": 0,
            },
          },
          transitions: {
            [`e${S}`]: bucket(80, 20, true),
            [`s${S}`]: bucket(100, 20, true),
            [`d${S}`]: bucket(130, 20, true),
            [`${S}t`]: bucket(120, 20, true),
            [`${S}a`]: bucket(140, 20, true),
            th: bucket(60, 20, false),
          },
        },
      },
    };
    const d = attribute(stats);
    expect(d.wordEndMedianMs).toBe(100);
    expect(d.wordStartMedianMs).toBe(130);

    const onlyIntra = attribute({
      ...stats,
      weeks: {
        "2026-W49": {
          ...(stats.weeks["2026-W49"] as WindowedStats["weeks"][string]),
          transitions: { th: bucket(60, 20, false) },
        },
      },
    });
    expect(onlyIntra.wordEndMedianMs).toBeNull();
    expect(onlyIntra.wordStartMedianMs).toBeNull();
  });
});

describe("validateRawLogV1_1 adaptive", () => {
  it("preserves adaptive metadata and stays compatible without it", () => {
    const adaptive = {
      kind: "adaptive",
      policyVersion: "d1.0",
      p: 0.4,
      targets: ["th", `${SPACE_TOKEN}e`],
    };
    const ok = validateRawLogV1_1({ ...makeTestLog(), adaptive });
    expect(ok.ok && ok.value.adaptive).toEqual(adaptive);

    const legacy = validateRawLogV1_1(makeTestLog());
    expect(legacy.ok && "adaptive" in legacy.value).toBe(false);

    for (const bad of [
      { kind: "drill", policyVersion: "d1.0", p: 0 },
      { kind: "probe", policyVersion: "", p: 0 },
      { kind: "probe", policyVersion: "d1.0", p: 1.5 },
      { kind: "probe", policyVersion: "d1.0", p: 0, targets: [1] },
      "adaptive",
    ]) {
      expect(validateRawLogV1_1({ ...makeTestLog(), adaptive: bad }).ok).toBe(
        false,
      );
    }
  });
});
