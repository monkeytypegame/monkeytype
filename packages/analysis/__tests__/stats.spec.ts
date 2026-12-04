import { describe, expect, it } from "vitest";
import type { KeyEventV1_1 } from "../src/types";
import { align } from "../src/align";
import { estimatePollingQuantum } from "../src/math";
import {
  accumulate,
  collapseWindowedStats,
  createEmptyStats,
  isoWeekDiff,
  mergeStats,
  toIsoWeekKey,
} from "../src/stats";
import { makeTestLog } from "./fixtures";

function buildTimedEvents(
  text: string,
  ikis: number[],
  holdMs: number | null = 65,
): KeyEventV1_1[] {
  const events: KeyEventV1_1[] = [];
  let t = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (i > 0) {
      t += ikis[i - 1] ?? 50;
    }
    const ch = text[i] ?? "";
    events.push({
      t: Math.round(t * 10) / 10,
      d: holdMs,
      code: ch === " " ? "Space" : `Key${ch.toUpperCase()}`,
      key: ch,
    });
  }
  return events;
}

describe("stats (windowed accumulation, pause filtering, merge, decay)", () => {
  it("guards iki === 0 before Math.log so log moments never become -Infinity or NaN", () => {
    const events = buildTimedEvents("the", [0, 48], 60);
    const aligned = align(makeTestLog({ target: "the", events }));
    const stats = accumulate(aligned);
    const week = toIsoWeekKey(aligned.startedAt);
    const th = stats.weeks[week]?.transitions["th"];

    expect(th).toBeDefined();
    expect(th?.n).toBe(1);
    expect(th?.nZeroIki).toBe(1);
    expect(th?.sumIkiMs).toBe(0);
    expect(th?.ikiLogN).toBe(0);
    expect(th?.sumLogIki).toBe(0);
    expect(th?.sumLogIki2).toBe(0);
    expect(Number.isFinite(th?.sumLogIki)).toBe(true);
    expect(Number.isFinite(th?.sumLogIki2)).toBe(true);
    // Rollover still recorded when prev.d = 60 and iki = 0
    expect(th?.rolloverCount).toBe(1);
    expect(th?.rolloverN).toBe(1);
    expect(th?.sumFlightMs).toBe(-60);
  });

  it("tracks nTrans and nOmit cleanly and excludes d === null only from rollover/flight denominators", () => {
    // "teh" (transpose) + "quck" (omission of 'i') with d: null on several keys
    const events: KeyEventV1_1[] = [
      { t: 0, d: null, code: "KeyT", key: "t" },
      { t: 45, d: null, code: "KeyE", key: "e" }, // transpose on "th", prev.d === null
      { t: 60, d: 55, code: "KeyH", key: "h" }, // transpose on "he", prev.d === null
      { t: 110, d: 55, code: "Space", key: " " },
      { t: 160, d: 55, code: "KeyQ", key: "q" },
      { t: 210, d: null, code: "KeyU", key: "u" },
      { t: 275, d: 55, code: "KeyC", key: "c" }, // omission of 'i' on "ui", prev.d === null
      { t: 325, d: null, code: "KeyK", key: "k" },
    ];
    const aligned = align(makeTestLog({ target: "the quick", events }));
    const stats = accumulate(aligned);
    const week = toIsoWeekKey(aligned.startedAt);
    const bucket = stats.weeks[week];

    // "th": d===null excluded from rolloverN/flightN, but STILL counted in n, ikiLogN, errs, nTrans!
    expect(bucket?.transitions["th"]?.n).toBe(1);
    expect(bucket?.transitions["th"]?.ikiLogN).toBe(1);
    expect(bucket?.transitions["th"]?.errs).toBe(1);
    expect(bucket?.transitions["th"]?.nTrans).toBe(1);
    expect(bucket?.transitions["th"]?.rolloverN).toBe(0);
    expect(bucket?.transitions["th"]?.flightN).toBe(0);

    // "ui": omission counted in n, ikiLogN, errs, nOmit despite prev.d === null
    expect(bucket?.transitions["ui"]?.n).toBe(1);
    expect(bucket?.transitions["ui"]?.errs).toBe(1);
    expect(bucket?.transitions["ui"]?.nOmit).toBe(1);
    expect(bucket?.transitions["ui"]?.rolloverN).toBe(0);

    // "qu": prev.d = 55 is present, so rolloverN = 1, flightN = 1
    expect(bucket?.transitions["qu"]?.rolloverN).toBe(1);
    expect(bucket?.transitions["qu"]?.flightN).toBe(1);
  });

  it("pause-filters distraction outliers while retaining genuine slow transitions", () => {
    // 235 WPM run (median ~50 ms):
    // Cutoff = max(250, 2.5 * 50) = 250 ms
    // Transition "ce" at 180 ms (real slow SFB) is KEPT;
    // Transition "␣a" at 950 ms (distraction pause) is FILTERED.
    const target = "the face and";
    // transitions: t-h, h-e, e-␣, ␣-f, f-a, a-c, c-e, e-␣, ␣-a, a-n, n-d
    const ikis = [50, 50, 50, 50, 50, 50, 180, 50, 950, 50, 50];
    const aligned = align(
      makeTestLog({ target, events: buildTimedEvents(target, ikis) }),
    );
    const stats = accumulate(aligned);
    const week = toIsoWeekKey(aligned.startedAt);
    const bucket = stats.weeks[week];

    expect(bucket?.meta.pausedTransitionCount).toBe(1);
    expect(bucket?.transitions["ce"]?.n).toBe(1);
    expect(bucket?.transitions["ce"]?.sumIkiMs).toBe(180);
    expect(bucket?.transitions["␣a"]).toBeUndefined();
  });

  it("is pure/non-mutating and satisfies mergeStats associativity and commutativity", () => {
    const week1Ts = Date.UTC(2026, 9, 5, 10, 0, 0); // 2026-W41
    const week2Ts = Date.UTC(2026, 9, 12, 10, 0, 0); // 2026-W42

    const logA = align(
      makeTestLog({
        logId: "01JDM8Z6N3K8Q7M4W2P9V1X001",
        startedAt: week1Ts,
        target: "the end",
        events: buildTimedEvents("the end", [48, 52, 60, 55, 49, 51]),
      }),
    );
    const logB = align(
      makeTestLog({
        logId: "01JDM8Z6N3K8Q7M4W2P9V1X002",
        startedAt: week1Ts + 60_000,
        aborted: true,
        resultId: undefined,
        target: "the quick",
        events: [
          { t: 0, d: 60, code: "KeyT", key: "t" },
          { t: 52, d: 60, code: "KeyG", key: "g" }, // err on "th"
          { t: 170, d: 45, code: "Backspace", key: "Backspace" },
          { t: 230, d: 60, code: "KeyH", key: "h" }, // recovery 178 ms
          { t: 280, d: 60, code: "KeyE", key: "e" },
        ],
      }),
    );
    const logC = align(
      makeTestLog({
        logId: "01JDM8Z6N3K8Q7M4W2P9V1X003",
        startedAt: week2Ts,
        target: "end the",
        events: buildTimedEvents("end the", [44, 46, 54, 58, 42, 47]),
      }),
    );

    const empty = createEmptyStats();
    const sA = accumulate(logA, empty);
    const sB = accumulate(logB);
    const sC = accumulate(logC);

    // Immutability check
    expect(empty.weeks).toEqual({});

    // Commutativity: merge(A, B) === merge(B, A)
    expect(mergeStats(sA, sB)).toEqual(mergeStats(sB, sA));

    // Associativity: merge(merge(A, B), C) === merge(A, merge(B, C))
    const leftAssoc = mergeStats(mergeStats(sA, sB), sC);
    const rightAssoc = mergeStats(sA, mergeStats(sB, sC));
    expect(leftAssoc).toEqual(rightAssoc);

    // Verify completed vs aborted counts in week 1
    const w1 = toIsoWeekKey(week1Ts);
    expect(leftAssoc.weeks[w1]?.meta.completedCount).toBe(1);
    expect(leftAssoc.weeks[w1]?.meta.abortedCount).toBe(1);
    expect(leftAssoc.weeks[w1]?.transitions["th"]?.errs).toBe(1);
    expect(leftAssoc.weeks[w1]?.transitions["th"]?.errRecoveryMs).toBe(178);
  });

  it("computes ISO week keys across year boundaries and applies exponential recency decay", () => {
    // 2026-12-31 is Thursday -> 2026-W53 (2026 is a 53-week ISO year!)
    expect(toIsoWeekKey(Date.UTC(2026, 11, 31))).toBe("2026-W53");
    expect(toIsoWeekKey(Date.UTC(2027, 0, 4))).toBe("2027-W01");
    expect(isoWeekDiff("2026-W53", "2027-W01")).toBe(1);
    expect(isoWeekDiff("2026-W49", "2026-W53")).toBe(4);

    // Old week (4 weeks before reference): "th" took 100 ms
    // Current week (reference): "th" takes 50 ms
    // With halfLifeWeeks = 4, old weight = 0.5, current weight = 1.0
    // Weighted mean = (100 * 0.5 + 50 * 1.0) / 1.5 = 66.6667 ms
    const oldLog = align(
      makeTestLog({
        startedAt: Date.UTC(2026, 10, 30), // 2026-W49
        target: "the",
        events: buildTimedEvents("the", [100, 50]),
      }),
    );
    const newLog = align(
      makeTestLog({
        startedAt: Date.UTC(2026, 11, 28), // 2026-W53 (4 weeks later)
        target: "the",
        events: buildTimedEvents("the", [50, 50]),
      }),
    );

    const stats = accumulate(newLog, accumulate(oldLog));
    const collapsed = collapseWindowedStats(stats, { halfLifeWeeks: 4 });
    const th = collapsed.transitions["th"];

    expect(collapsed.referenceWeek).toBe("2026-W53");
    expect(th?.rawN).toBe(2);
    expect(th?.n).toBeCloseTo(1.5, 6);
    expect((th?.sumIkiMs ?? 0) / (th?.n ?? 1)).toBeCloseTo(200 / 3, 4);
  });

  it("estimates USB/browser polling quantum across 125 Hz, 250 Hz, 1000 Hz, and 0.1 ms streams", () => {
    expect(estimatePollingQuantum([48, 56, 64, 40, 72, 80, 48])).toBe(8);
    expect(estimatePollingQuantum([44, 48, 52, 56, 60, 64, 68])).toBe(4);
    expect(estimatePollingQuantum([47, 51, 53, 58, 62, 65, 49])).toBe(1);
    expect(
      estimatePollingQuantum([47.3, 51.8, 53.2, 58.6, 62.1, 65.9, 49.4]),
    ).toBe(0.1);
  });
});
