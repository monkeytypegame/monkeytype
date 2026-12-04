import { describe, expect, it } from "vitest";
import type { KeyEventV1_1, WindowedStats } from "../src/types";
import { align } from "../src/align";
import {
  attribute,
  classifyTransition,
  computeWordlistFrequencies,
  inferEmpiricalBiomechanicalClass,
} from "../src/attribute";
import { accumulate, createEmptyStats } from "../src/stats";
import { makeTestLog } from "./fixtures";

function synthRun(
  target: string,
  pairIkiMap: Record<string, number>,
  defaultIki = 50,
  errorPairs: Record<string, number> = {},
): KeyEventV1_1[] {
  const events: KeyEventV1_1[] = [];
  let t = 0;
  for (let i = 0; i < target.length; i += 1) {
    const ch = target[i] ?? "";
    const prev = i > 0 ? (target[i - 1] ?? "") : null;
    const tKey =
      prev !== null
        ? `${prev === " " ? "␣" : prev}${ch === " " ? "␣" : ch}`
        : null;
    const iki = tKey !== null ? (pairIkiMap[tKey] ?? defaultIki) : 0;

    if (i > 0) {
      t += iki;
    }

    const recoveryMs = tKey !== null ? errorPairs[tKey] : undefined;
    if (recoveryMs !== undefined) {
      // Press a wrong key, Backspace, then press the right key after recoveryMs.
      events.push({
        t: Math.round(t * 10) / 10,
        d: 60,
        code: "KeyZ",
        key: ch === "z" ? "x" : "z",
      });
      events.push({
        t: Math.round((t + recoveryMs * 0.6) * 10) / 10,
        d: 40,
        code: "Backspace",
        key: "Backspace",
      });
      t += recoveryMs;
    }

    events.push({
      t: Math.round(t * 10) / 10,
      d: 65,
      code: ch === " " ? "Space" : `Key${ch.toUpperCase()}`,
      key: ch,
    });
  }
  return events;
}

describe("attribute (Tier 1 self-ceiling diagnostics)", () => {
  it("classifies QWERTY biomechanical classes and falls back to 'other' on non-QWERTY layouts", () => {
    expect(classifyTransition("th", false, "qwerty")).toBe("hand-alt");
    expect(classifyTransition("er", false, "qwerty")).toBe("same-hand-roll");
    expect(classifyTransition("ed", false, "qwerty")).toBe("same-finger");
    expect(classifyTransition("ce", false, "qwerty")).toBe("same-finger");
    expect(classifyTransition("␣t", true, "qwerty")).toBe("word-boundary");
    expect(classifyTransition("e␣", true, "qwerty")).toBe("word-boundary");

    // Non-QWERTY layouts fall back gracefully to "other" (overall self-ceiling)
    expect(classifyTransition("th", false, "colemak")).toBe("other");
    expect(classifyTransition("ed", false, "dvorak")).toBe("other");
    // Word-boundary still recognized across layouts
    expect(classifyTransition("␣t", true, "colemak")).toBe("word-boundary");
  });

  it("ranks a frequent slow transition above both rare slow and fast frequent transitions", () => {
    // Repeat a sentence where "th" is frequent (8x per run) and slow (120 ms),
    // "qz" is rare (1x per run) and slow (140 ms), and "he"/"in"/"an" are fast (45-50 ms).
    const target = "the the the the the the the the in an in an in an qz";
    const pairIkis: Record<string, number> = {
      th: 120,
      qz: 140,
      he: 45,
      in: 45,
      an: 48,
      "e␣": 48,
      "␣t": 50,
    };

    let stats: WindowedStats = createEmptyStats();
    for (let run = 0; run < 6; run += 1) {
      const aligned = align(
        makeTestLog({
          logId: `01JDM8Z6N3K8Q7M4W2P9V1X00${run}`,
          target,
          events: synthRun(target, pairIkis, 48),
        }),
      );
      stats = accumulate(aligned, stats);
    }

    const diag = attribute(stats);
    expect(diag.completedTests).toBe(6);
    expect(diag.overallConfidence).toBe("medium");
    expect(diag.bottlenecks.length).toBeGreaterThan(0);

    const top = diag.bottlenecks[0];
    const qzItem = diag.bottlenecks.find((b) => b.transition === "qz");
    const heItem = diag.bottlenecks.find((b) => b.transition === "he");

    expect(top?.transition).toBe("th");
    expect(top?.estimatedWpmGain).toBeGreaterThan(
      qzItem?.estimatedWpmGain ?? 0,
    );
    expect(top?.estimatedWpmGain).toBeGreaterThan(
      heItem?.estimatedWpmGain ?? 0,
    );
    expect(top?.msPerWordSaved).toBeGreaterThan(0);
  });

  it("prices error-recovery cost so an error-prone transition outranks an equally fast clean transition", () => {
    const target = "the the the the and and and and";
    let stats = createEmptyStats();

    for (let run = 0; run < 5; run += 1) {
      // Both "th" and "an" have 55 ms base IKI, but "th" triggers a 300 ms recovery every run.
      const events = synthRun(target, { th: 55, an: 55 }, 50, { th: 300 });
      stats = accumulate(align(makeTestLog({ target, events })), stats);
    }

    const diag = attribute(stats);
    const th = diag.bottlenecks.find((b) => b.transition === "th");
    const an = diag.bottlenecks.find((b) => b.transition === "an");

    expect(th).toBeDefined();
    expect(an).toBeDefined();
    expect(th?.errorRate).toBeGreaterThan(0);
    expect(th?.meanRecoveryMs).toBeCloseTo(300, 0);
    expect(th?.effectiveCostMs).toBeGreaterThan(an?.effectiveCostMs ?? 0);
    expect(th?.estimatedWpmGain).toBeGreaterThan(an?.estimatedWpmGain ?? 0);
  });

  it("computes intra-word vs word-boundary shares accurately", () => {
    // Make word-boundary transitions ("␣t", "e␣") very slow (150 ms) while intra-word are fast (45 ms).
    const target = "the the the the the the";
    const events = synthRun(
      target,
      { "␣t": 150, "e␣": 150, th: 45, he: 45 },
      45,
    );

    let stats = createEmptyStats();
    for (let i = 0; i < 4; i += 1) {
      stats = accumulate(align(makeTestLog({ target, events })), stats);
    }

    const diag = attribute(stats);
    expect(diag.wordBoundaryShare).toBeGreaterThan(0.8);
    expect(diag.intraWordShare).toBeLessThan(0.2);
    expect(diag.wordBoundaryShare + diag.intraWordShare).toBeCloseTo(1, 3);
    expect(diag.bottlenecks[0]?.isWordBoundary).toBe(true);
  });

  it("supports goal wordlist weighting and shows low-sample confidence without hiding data after 3 tests", () => {
    const target = "the end quick";
    const events = synthRun(target, { th: 95, qu: 130 }, 50);

    // Only 3 tests -> must still return diagnostics, tagged with low overall confidence
    let smallStats = createEmptyStats();
    for (let i = 0; i < 3; i += 1) {
      smallStats = accumulate(
        align(makeTestLog({ target, events })),
        smallStats,
      );
    }

    // Large dataset (30 tests) for uncertainty-width comparison
    let largeStats = createEmptyStats();
    for (let i = 0; i < 30; i += 1) {
      largeStats = accumulate(
        align(makeTestLog({ target, events })),
        largeStats,
      );
    }

    // Goal wordlist heavily weighted toward "the" makes "th" dominate over "qu"
    const heavyTheWordlist = ["the", "the", "the", "the", "the", "quick"];
    const freqs = computeWordlistFrequencies(heavyTheWordlist);
    expect(freqs["th"]).toBeGreaterThan(freqs["qu"] ?? 0);

    const smallDiag = attribute(smallStats, undefined, {
      wordlist: heavyTheWordlist,
    });
    const largeDiag = attribute(largeStats, undefined, {
      wordlist: heavyTheWordlist,
    });

    expect(smallDiag.overallConfidence).toBe("low");
    expect(smallDiag.bottlenecks.length).toBeGreaterThan(0);
    expect(largeDiag.overallConfidence).toBe("high");

    const smallTh = smallDiag.bottlenecks.find((b) => b.transition === "th");
    const largeTh = largeDiag.bottlenecks.find((b) => b.transition === "th");
    expect(smallTh?.confidence).toBe("low");
    expect(largeTh?.confidence).toBe("high");

    const smallWidth = (smallTh?.wpmGainHigh ?? 0) - (smallTh?.wpmGainLow ?? 0);
    const largeWidth = (largeTh?.wpmGainHigh ?? 0) - (largeTh?.wpmGainLow ?? 0);
    expect(smallWidth).toBeGreaterThan(largeWidth);
  });

  it("returns clean zeroed diagnostics on empty stats with no NaN or Infinity", () => {
    const diag = attribute(createEmptyStats());
    expect(diag.completedTests).toBe(0);
    expect(diag.abortedTests).toBe(0);
    expect(diag.bottlenecks).toEqual([]);
    expect(diag.wordBoundaryShare).toBe(0);
    expect(diag.intraWordShare).toBe(0);
    expect(diag.medianWpm).toBeNull();
    expect(diag.trimmedWpm).toBeNull();
    expect(diag.overallConfidence).toBe("low");
  });

  it("handles all-zero IKI chords and goal.layout propagation without NaN or Infinity", () => {
    const events: KeyEventV1_1[] = [
      { t: 0, d: 50, code: "KeyT", key: "t" },
      { t: 0, d: 50, code: "KeyH", key: "h" },
      { t: 0, d: 50, code: "KeyE", key: "e" },
    ];
    const log = makeTestLog({
      target: "the",
      events,
      goal: {
        mode: "words",
        mode2: 10,
        language: "english",
        layout: "colemak",
        kind: "sustained",
      },
    });
    const stats = accumulate(align(log));
    const diag = attribute(stats, log.goal);
    expect(
      diag.bottlenecks.every((b) => b.biomechanicalClass === "other"),
    ).toBe(true);
    expect(
      diag.bottlenecks.every((b) => b.classificationSource === "fallback"),
    ).toBe(true);
    expect(
      diag.bottlenecks.every((b) => Number.isFinite(b.estimatedWpmGain)),
    ).toBe(true);
    expect(diag.medianWpm).toBeNull();
    expect(diag.trimmedWpm).toBeNull();
  });

  it("uses outcome-first empirical IND/SHR/SFB classification when sample count allows and falls back to geometry for sparse pairs", () => {
    expect(
      inferEmpiricalBiomechanicalClass(0.85, -18, 15, 15, {
        userExhibitsRollover: true,
      }),
    ).toBe("hand-alt");
    expect(
      inferEmpiricalBiomechanicalClass(0.4, -2, 15, 15, {
        userExhibitsRollover: true,
      }),
    ).toBe("same-hand-roll");
    expect(
      inferEmpiricalBiomechanicalClass(0.05, 32, 15, 15, {
        userExhibitsRollover: true,
      }),
    ).toBe("same-finger");
    expect(
      inferEmpiricalBiomechanicalClass(0.9, -20, 4, 4, {
        userExhibitsRollover: true,
      }),
    ).toBeNull();
    expect(
      inferEmpiricalBiomechanicalClass(0, 40, 20, 20, {
        userExhibitsRollover: false,
      }),
    ).toBeNull();

    // Elite typist alt-fingers QWERTY SFB "ed" with strong rollover (flight = -20ms),
    // types "ce" as true SFB (flight = +45ms, no overlap), and has sparse "qz" (n = 1).
    const denseTarget = "ed ed ed ed ed ce ce ce ce ce";
    const sparseTarget = "qz";
    let stats = createEmptyStats();

    for (let r = 0; r < 3; r += 1) {
      stats = accumulate(
        align(
          makeTestLog({
            target: denseTarget,
            events: synthRun(denseTarget, { ed: 45, ce: 110 }, 50),
          }),
        ),
        stats,
      );
    }
    stats = accumulate(
      align(
        makeTestLog({
          target: sparseTarget,
          events: synthRun(sparseTarget, { qz: 130 }, 50),
        }),
      ),
      stats,
    );

    const diag = attribute(stats);
    const edItem = diag.bottlenecks.find((b) => b.transition === "ed");
    const ceItem = diag.bottlenecks.find((b) => b.transition === "ce");
    const qzItem = diag.bottlenecks.find((b) => b.transition === "qz");

    expect(edItem?.biomechanicalClass).toBe("hand-alt");
    expect(edItem?.classificationSource).toBe("empirical");

    expect(ceItem?.biomechanicalClass).toBe("same-finger");
    expect(ceItem?.classificationSource).toBe("empirical");

    expect(qzItem?.biomechanicalClass).toBe("same-finger");
    expect(qzItem?.classificationSource).toBe("geometry");
  });
});
