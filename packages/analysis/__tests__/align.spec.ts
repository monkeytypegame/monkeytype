import { describe, expect, it } from "vitest";
import type { KeyEventV1_1, Platform, RawLogV1_1 } from "../src/types";
import { align } from "../src/align";
import { makeTestLog, typeEvents } from "./fixtures";

describe("align", () => {
  it("computes 235 WPM rollover (d > iki), flightMs, and trailing d: null accurately", () => {
    // 235 WPM ≈ 51.1 ms/char; holds of ~68 ms yield ~17 ms overlap (negative flight)
    const target = "the quick brown";
    const events = typeEvents(target, 51.0, 68.0);
    const last = events[events.length - 1];
    if (last !== undefined) {
      last.d = null; // trailing key still held past capture wait
    }

    const aligned = align(makeTestLog({ target, events }));
    expect(aligned.trace).toHaveLength(events.length);
    expect(aligned.summary.errorCount).toBe(0);
    expect(aligned.summary.correctChars).toBe(target.length);

    // Every char after index 0 has overlapMs = 68 - 51 = 17, flightMs = 51 - 68 = -17
    for (let i = 1; i < aligned.trace.length; i += 1) {
      const ks = aligned.trace[i];
      expect(ks?.eventIndex).toBe(i);
      expect(ks?.ikiMs).toBe(51);
      expect(ks?.overlapMs).toBe(17);
      expect(ks?.flightMs).toBe(-17);
    }

    // Trailing key has d: null
    expect(aligned.trace[aligned.trace.length - 1]?.d).toBeNull();
    expect(aligned.summary.rolloverCount).toBe(target.length - 1);
    expect(aligned.summary.rolloverEligibleCount).toBe(target.length - 1);

    // Word boundaries vs intra-word transitions
    expect(aligned.trace[1]?.transition).toBe("th");
    expect(aligned.trace[1]?.isWordBoundary).toBe(false);
    expect(aligned.trace[3]?.transition).toBe("e␣");
    expect(aligned.trace[3]?.isWordBoundary).toBe(true);
    expect(aligned.trace[4]?.transition).toBe("␣q");
    expect(aligned.trace[4]?.isWordBoundary).toBe(true);
    expect(aligned.trace[5]?.transition).toBe("qu");
    expect(aligned.trace[5]?.isWordBoundary).toBe(false);
  });

  it("handles d: null mid-stream without fabricating overlap or flight", () => {
    const events: KeyEventV1_1[] = [
      { t: 0, d: null, code: "KeyT", key: "t" },
      { t: 50, d: 60, code: "KeyH", key: "h" },
      { t: 100, d: 60, code: "KeyE", key: "e" },
    ];
    const aligned = align(makeTestLog({ target: "the", events }));
    expect(aligned.trace[1]?.ikiMs).toBe(50);
    expect(aligned.trace[1]?.overlapMs).toBeNull();
    expect(aligned.trace[1]?.flightMs).toBeNull();
    expect(aligned.trace[2]?.overlapMs).toBe(10);
    expect(aligned.trace[2]?.flightMs).toBe(-10);
  });

  it("preserves iki === 0 same-poll-tick chords and computes rollover", () => {
    const events: KeyEventV1_1[] = [
      { t: 0, d: 62, code: "KeyT", key: "t" },
      { t: 0, d: 55, code: "KeyH", key: "h" },
      { t: 48, d: 60, code: "KeyE", key: "e" },
    ];
    const aligned = align(makeTestLog({ target: "the", events }));
    expect(aligned.trace[1]?.ikiMs).toBe(0);
    expect(aligned.trace[1]?.overlapMs).toBe(62);
    expect(aligned.trace[1]?.flightMs).toBe(-62);
    expect(aligned.trace[1]?.transition).toBe("th");
    expect(aligned.trace[1]?.error).toBeNull();
  });

  it("keeps Shift/Alt/Control/Meta modifiers out of character alignment", () => {
    const events: KeyEventV1_1[] = [
      { t: 0, d: 90, code: "ShiftLeft", key: "Shift" },
      { t: 20, d: 50, code: "KeyT", key: "T" },
      { t: 70, d: 50, code: "KeyH", key: "h" },
      { t: 120, d: 50, code: "KeyE", key: "e" },
    ];
    const aligned = align(makeTestLog({ target: "The", events }));
    expect(aligned.trace[0]?.kind).toBe("modifier");
    expect(aligned.trace[1]?.kind).toBe("char");
    expect(aligned.trace[1]?.ikiMs).toBeNull(); // first non-modifier key
    expect(aligned.trace[1]?.error).toBeNull();
    expect(aligned.trace[2]?.transition).toBe("Th");
    expect(aligned.trace[2]?.ikiMs).toBe(50);
    expect(aligned.summary.errorCount).toBe(0);
    expect(aligned.summary.correctChars).toBe(3);
  });

  it("attributes errRecoveryMs for immediate Backspace correction", () => {
    const events: KeyEventV1_1[] = [
      { t: 0, d: 55, code: "KeyT", key: "t" },
      { t: 50, d: 55, code: "KeyG", key: "g" }, // error on "th"
      { t: 180, d: 50, code: "Backspace", key: "Backspace" },
      { t: 240, d: 55, code: "KeyH", key: "h" }, // completes recovery: 240 - 50 = 190ms
      { t: 290, d: 55, code: "KeyE", key: "e" }, // clean "he", iki=50ms
    ];
    const aligned = align(makeTestLog({ target: "the", events }));

    expect(aligned.trace[1]?.error).toBe("sub");
    expect(aligned.trace[1]?.transition).toBe("th");
    expect(aligned.trace[1]?.wasDeleted).toBe(true);
    expect(aligned.trace[1]?.errRecoveryMs).toBe(190);

    expect(aligned.trace[2]?.kind).toBe("backspace");
    expect(aligned.trace[2]?.isRecovery).toBe(true);

    expect(aligned.trace[3]?.error).toBeNull();
    expect(aligned.trace[3]?.isRecovery).toBe(true);

    expect(aligned.trace[4]?.error).toBeNull();
    expect(aligned.trace[4]?.isRecovery).toBe(false);
    expect(aligned.trace[4]?.transition).toBe("he");
    expect(aligned.trace[4]?.ikiMs).toBe(50);
    expect(aligned.summary.correctChars).toBe(3);
  });

  it("attributes full errRecoveryMs for delayed multi-key correction", () => {
    const events: KeyEventV1_1[] = [
      { t: 0, d: 55, code: "KeyT", key: "t" },
      { t: 50, d: 55, code: "KeyG", key: "g" }, // error on "th" at t=50
      { t: 100, d: 55, code: "KeyE", key: "e" }, // typed over error, later deleted
      { t: 150, d: 55, code: "Space", key: " " }, // typed over error, later deleted
      { t: 250, d: 40, code: "Backspace", key: "Backspace" },
      { t: 310, d: 40, code: "Backspace", key: "Backspace" },
      { t: 370, d: 40, code: "Backspace", key: "Backspace" },
      { t: 430, d: 55, code: "KeyH", key: "h" }, // corrects pos 1: 430 - 50 = 380ms
      { t: 480, d: 55, code: "KeyE", key: "e" }, // clean "he" (50ms)
      { t: 530, d: 55, code: "Space", key: " " }, // clean "e␣" (50ms)
      { t: 590, d: 55, code: "KeyQ", key: "q" }, // clean "␣q" (60ms)
    ];
    const aligned = align(makeTestLog({ target: "the q", events }));

    expect(aligned.trace[1]?.errRecoveryMs).toBe(380);
    expect(aligned.trace[1]?.wasDeleted).toBe(true);
    expect(aligned.trace[2]?.wasDeleted).toBe(true);
    expect(aligned.trace[3]?.wasDeleted).toBe(true);
    expect(aligned.trace[7]?.isRecovery).toBe(true);
    expect(aligned.trace[8]?.isRecovery).toBe(false);
    expect(aligned.trace[8]?.transition).toBe("he");
    expect(aligned.trace[9]?.transition).toBe("e␣");
    expect(aligned.trace[10]?.transition).toBe("␣q");

    // Time conservation: 50 (g) + 380 (recovery) + 50 (he) + 50 (e␣) + 60 (␣q) === 590ms!
    const cleanAndErrSum = aligned.trace
      .filter(
        (k) =>
          k.kind === "char" &&
          !k.isRecovery &&
          !(k.wasDeleted && k.error === null),
      )
      .reduce((acc, k) => acc + (k.ikiMs ?? 0) + (k.errRecoveryMs ?? 0), 0);
    expect(cleanAndErrSum).toBe(590);
  });

  it("aligns platform-aware word-delete (Alt+Backspace on mac, Ctrl+Backspace on win/linux)", () => {
    const buildWordDeleteLog = (
      platform: Platform,
      modCode: string,
      modKey: string,
    ): RawLogV1_1 =>
      makeTestLog({
        platform,
        target: "the quick",
        events: [
          { t: 0, d: 50, code: "KeyT", key: "t" },
          { t: 50, d: 50, code: "KeyH", key: "h" },
          { t: 100, d: 50, code: "KeyE", key: "e" },
          { t: 150, d: 50, code: "Space", key: " " },
          { t: 210, d: 50, code: "KeyQ", key: "q" },
          { t: 260, d: 50, code: "KeyX", key: "x" }, // error on "qu"
          { t: 310, d: 50, code: "KeyI", key: "i" },
          { t: 380, d: 80, code: modCode, key: modKey },
          { t: 400, d: 40, code: "Backspace", key: "Backspace" },
          { t: 460, d: 50, code: "KeyQ", key: "q" }, // retype prefix (recovery)
          { t: 510, d: 50, code: "KeyU", key: "u" }, // corrects "u": 510 - 260 = 250ms
          { t: 560, d: 50, code: "KeyI", key: "i" },
          { t: 610, d: 50, code: "KeyC", key: "c" },
          { t: 660, d: 50, code: "KeyK", key: "k" },
        ],
      });

    // mac + Alt+Backspace -> word_delete
    const macAligned = align(buildWordDeleteLog("mac", "AltLeft", "Alt"));
    expect(macAligned.trace[8]?.kind).toBe("word_delete");
    expect(macAligned.summary.wordDeleteCount).toBe(1);
    expect(macAligned.trace[4]?.wasDeleted).toBe(true); // q deleted
    expect(macAligned.trace[5]?.wasDeleted).toBe(true); // x deleted
    expect(macAligned.trace[6]?.wasDeleted).toBe(true); // i deleted
    expect(macAligned.trace[5]?.errRecoveryMs).toBe(250);
    expect(macAligned.trace[9]?.isRecovery).toBe(true); // retyped q
    expect(macAligned.trace[10]?.isRecovery).toBe(true); // retyped u
    expect(macAligned.trace[11]?.isRecovery).toBe(false); // clean ui
    expect(macAligned.trace[11]?.transition).toBe("ui");
    expect(macAligned.summary.correctChars).toBe(9);

    // win + Ctrl+Backspace -> word_delete
    const winAligned = align(
      buildWordDeleteLog("win", "ControlLeft", "Control"),
    );
    expect(winAligned.trace[8]?.kind).toBe("word_delete");
    expect(winAligned.trace[5]?.errRecoveryMs).toBe(250);
    expect(winAligned.summary.correctChars).toBe(9);

    // linux + Ctrl+Backspace -> word_delete
    const linuxAligned = align(
      buildWordDeleteLog("linux", "ControlLeft", "Control"),
    );
    expect(linuxAligned.trace[8]?.kind).toBe("word_delete");
    expect(linuxAligned.trace[5]?.errRecoveryMs).toBe(250);

    // mac + Ctrl+Backspace -> single backspace (NOT word_delete)
    const macCtrl = align(buildWordDeleteLog("mac", "ControlLeft", "Control"));
    expect(macCtrl.trace[8]?.kind).toBe("backspace");
    expect(macCtrl.summary.wordDeleteCount).toBe(0);
    expect(macCtrl.trace[4]?.wasDeleted).toBe(false); // q was NOT deleted
    expect(macCtrl.trace[6]?.wasDeleted).toBe(true); // only i was deleted

    // word_delete after trailing space removes both the space and the preceding word
    const afterSpaceEvents: KeyEventV1_1[] = [
      { t: 0, d: 50, code: "KeyT", key: "t" },
      { t: 50, d: 50, code: "KeyX", key: "x" }, // err on "th"
      { t: 100, d: 50, code: "KeyE", key: "e" },
      { t: 150, d: 50, code: "Space", key: " " },
      { t: 220, d: 80, code: "AltLeft", key: "Alt" },
      { t: 240, d: 40, code: "Backspace", key: "Backspace" },
      { t: 300, d: 50, code: "KeyT", key: "t" },
      { t: 350, d: 50, code: "KeyH", key: "h" }, // recovers pos 1: 350 - 50 = 300ms
      { t: 400, d: 50, code: "KeyE", key: "e" },
      { t: 450, d: 50, code: "Space", key: " " },
      { t: 500, d: 50, code: "KeyE", key: "e" },
      { t: 550, d: 50, code: "KeyN", key: "n" },
      { t: 600, d: 50, code: "KeyD", key: "d" },
    ];
    const afterSpace = align(
      makeTestLog({
        platform: "mac",
        target: "the end",
        events: afterSpaceEvents,
      }),
    );
    expect(afterSpace.trace[5]?.kind).toBe("word_delete");
    expect(afterSpace.trace[0]?.wasDeleted).toBe(true);
    expect(afterSpace.trace[3]?.wasDeleted).toBe(true);
    expect(afterSpace.trace[1]?.errRecoveryMs).toBe(300);
    expect(afterSpace.summary.correctChars).toBe(7);
  });

  it("classifies transpositions (uncorrected and corrected), insertions, skips, and skipped spaces", () => {
    // Uncorrected transposition: "teh" for "the"
    const transLog = makeTestLog({
      target: "the",
      events: typeEvents("teh", 50),
    });
    const transAligned = align(transLog);
    expect(transAligned.trace[1]?.error).toBe("transpose");
    expect(transAligned.trace[1]?.transition).toBe("th");
    expect(transAligned.trace[2]?.error).toBe("transpose");
    expect(transAligned.trace[2]?.transition).toBe("he");

    // Corrected transposition: "teh" -> BS BS -> "he"
    const corrTransEvents: KeyEventV1_1[] = [
      { t: 0, d: 50, code: "KeyT", key: "t" },
      { t: 50, d: 50, code: "KeyE", key: "e" },
      { t: 95, d: 50, code: "KeyH", key: "h" },
      { t: 190, d: 40, code: "Backspace", key: "Backspace" },
      { t: 240, d: 40, code: "Backspace", key: "Backspace" },
      { t: 300, d: 50, code: "KeyH", key: "h" },
      { t: 350, d: 50, code: "KeyE", key: "e" },
    ];
    const corrTrans = align(
      makeTestLog({ target: "the", events: corrTransEvents }),
    );
    expect(corrTrans.trace[1]?.error).toBe("transpose");
    expect(corrTrans.trace[1]?.errRecoveryMs).toBe(250); // 300 - 50
    expect(corrTrans.trace[6]?.transition).toBe("he");
    expect(corrTrans.trace[6]?.isRecovery).toBe(false);

    // Mid-word insertion: "quwick" for "quick"
    const insAligned = align(
      makeTestLog({ target: "quick", events: typeEvents("quwick", 50) }),
    );
    expect(insAligned.trace[2]?.error).toBe("ins");
    expect(insAligned.trace[3]?.error).toBeNull(); // 'i' aligns cleanly
    expect(insAligned.trace[4]?.error).toBeNull(); // 'c'
    expect(insAligned.trace[5]?.error).toBeNull(); // 'k'

    // Mid-word skip: "quck" for "quick"
    const skipAligned = align(
      makeTestLog({ target: "quick", events: typeEvents("quck", 50) }),
    );
    expect(skipAligned.trace[2]?.error).toBe("skip");
    expect(skipAligned.trace[2]?.expected).toBe("i");
    expect(skipAligned.trace[2]?.transition).toBe("ui");
    expect(skipAligned.trace[3]?.error).toBeNull(); // 'k' aligns cleanly to pos 4
    expect(skipAligned.trace[3]?.transition).toBe("ck");

    // Skipped space: "theend" for "the end"
    const skipSpaceAligned = align(
      makeTestLog({ target: "the end", events: typeEvents("theend", 50) }),
    );
    expect(skipSpaceAligned.trace[3]?.error).toBe("skipped_space");
    expect(skipSpaceAligned.trace[3]?.isWordBoundary).toBe(true);
    expect(skipSpaceAligned.trace[3]?.transition).toBe("e␣");
    expect(skipSpaceAligned.trace[4]?.error).toBeNull(); // 'n' aligns to "end"[1]
    expect(skipSpaceAligned.trace[5]?.error).toBeNull(); // 'd' aligns to "end"[2]
  });

  it("handles stopOnError='letter' recovery without Backspace", () => {
    const events: KeyEventV1_1[] = [
      { t: 0, d: 50, code: "KeyT", key: "t" },
      { t: 50, d: 50, code: "KeyG", key: "g" }, // blocked at pos 1
      { t: 140, d: 50, code: "KeyH", key: "h" }, // recovers pos 1: 140 - 50 = 90ms
      { t: 190, d: 50, code: "KeyE", key: "e" },
    ];
    const log = makeTestLog({
      target: "the",
      events,
      settings: {
        stopOnError: "letter",
        blindMode: false,
        lazyMode: false,
        emulatedLayout: null,
        source: "free",
      },
    });
    const aligned = align(log);
    expect(aligned.trace[1]?.error).toBe("sub");
    expect(aligned.trace[1]?.errRecoveryMs).toBe(90);
    expect(aligned.trace[2]?.error).toBeNull();
    expect(aligned.trace[2]?.isRecovery).toBe(true);
    expect(aligned.trace[3]?.error).toBeNull();
    expect(aligned.trace[3]?.transition).toBe("he");
  });

  it("does not score unreached target text as skips on aborted runs or timed-mode targets", () => {
    // Aborted after typing "the qu" out of "the quick brown fox" (keeps >=2 lookahead words)
    const abortedLog = makeTestLog({
      aborted: true,
      abortedAt: 420.5,
      resultId: undefined,
      target: "the quick brown fox",
      events: typeEvents("the qu", 55),
    });
    const aligned = align(abortedLog);
    expect(aligned.aborted).toBe(true);
    expect(aligned.abortedAt).toBe(420.5);
    expect(aligned.summary.errorCount).toBe(0);
    expect(aligned.summary.correctChars).toBe(6);
    expect(aligned.summary.attemptedWords).toBe(2);
    expect(aligned.summary.totalTargetWords).toBe(4);
  });

  it("keeps held Backspace auto-repeats (repeat: true) in replay without desync", () => {
    const events: KeyEventV1_1[] = [
      { t: 0, d: 50, code: "KeyT", key: "t" },
      { t: 50, d: 50, code: "KeyX", key: "x" }, // err on "th"
      { t: 100, d: 50, code: "KeyY", key: "y" },
      { t: 150, d: 50, code: "KeyZ", key: "z" },
      { t: 250, d: 30, code: "Backspace", key: "Backspace", repeat: false },
      { t: 280, d: 30, code: "Backspace", key: "Backspace", repeat: true },
      { t: 310, d: 30, code: "Backspace", key: "Backspace", repeat: true },
      { t: 370, d: 50, code: "KeyH", key: "h" }, // recovers pos 1: 370 - 50 = 320ms
      { t: 420, d: 50, code: "KeyE", key: "e" },
    ];
    const aligned = align(makeTestLog({ target: "the", events }));
    expect(aligned.summary.backspaceCount).toBe(3);
    expect(aligned.trace[1]?.wasDeleted).toBe(true);
    expect(aligned.trace[2]?.wasDeleted).toBe(true);
    expect(aligned.trace[3]?.wasDeleted).toBe(true);
    expect(aligned.trace[1]?.errRecoveryMs).toBe(320);
    expect(aligned.trace[8]?.transition).toBe("he");
    expect(aligned.trace[8]?.error).toBeNull();
    expect(aligned.summary.correctChars).toBe(3);
  });

  it("enforces Monkeytype Space cursor rules (char-0 no-op, mid-word jump) and omits with bridgeIkiMs", () => {
    // Leading space at char 0 + double space at start of word 2 are true no-ops
    // and must not enter the edit buffer (so Backspace still deletes the inter-word space).
    const events: KeyEventV1_1[] = [
      { t: 0, d: 50, code: "Space", key: " " }, // no-op at word 0 char 0
      { t: 50, d: 50, code: "KeyT", key: "t" },
      { t: 100, d: 50, code: "KeyH", key: "h" },
      { t: 150, d: 50, code: "KeyE", key: "e" },
      { t: 200, d: 50, code: "Space", key: " " }, // valid space -> word 1 char 0
      { t: 250, d: 50, code: "Space", key: " " }, // no-op at word 1 char 0
      { t: 300, d: 50, code: "KeyE", key: "e" },
      { t: 350, d: 50, code: "KeyN", key: "n" },
      { t: 400, d: 50, code: "KeyD", key: "d" },
    ];
    const aligned = align(makeTestLog({ target: "the end", events }));
    expect(aligned.trace[0]?.error).toBeNull();
    expect(aligned.trace[0]?.targetPos).toBeNull();
    expect(aligned.trace[5]?.error).toBeNull();
    expect(aligned.trace[5]?.targetPos).toBeNull();
    expect(aligned.summary.errorCount).toBe(0);
    expect(aligned.summary.correctChars).toBe(7);

    // Mid-word space jumps to next word and tags omission with omittedChar + bridgeIkiMs
    const midWordSpace: KeyEventV1_1[] = [
      { t: 0, d: 50, code: "KeyQ", key: "q" },
      { t: 50, d: 50, code: "KeyU", key: "u" },
      { t: 115, d: 50, code: "Space", key: " " }, // jumps from "quick" to "fox"
      { t: 165, d: 50, code: "KeyF", key: "f" },
      { t: 215, d: 50, code: "KeyO", key: "o" },
      { t: 265, d: 50, code: "KeyX", key: "x" },
    ];
    const jumped = align(
      makeTestLog({ target: "quick fox", events: midWordSpace }),
    );
    expect(jumped.trace[2]?.error).toBe("skip");
    expect(jumped.trace[2]?.omittedChar).toBe("i");
    expect(jumped.trace[2]?.bridgeIkiMs).toBe(65);
    expect(jumped.trace[3]?.error).toBeNull();
    expect(jumped.trace[3]?.wordIndex).toBe(1);
  });

  it("tags adjacent transpositions with intraSwapIkiMs, b_early vs a_late, and word-boundary swaps at timeout/abort", () => {
    // Baseline ~50ms per char.
    // Case 1: b_early in "the end" -> 't'(0), 'e'(40), 'h'(52) [leadRatio=0.8, lagRatio=1.04]
    const bEarlyEvents: KeyEventV1_1[] = [
      { t: 0, d: 60, code: "KeyT", key: "t" },
      { t: 40, d: 60, code: "KeyE", key: "e" },
      { t: 52, d: 60, code: "KeyH", key: "h" },
      { t: 102, d: 60, code: "Space", key: " " },
      { t: 152, d: 60, code: "KeyE", key: "e" },
      { t: 202, d: 60, code: "KeyN", key: "n" },
      { t: 252, d: 60, code: "KeyD", key: "d" },
    ];
    const bEarly = align(
      makeTestLog({ target: "the end", events: bEarlyEvents }),
    );
    expect(bEarly.trace[1]?.error).toBe("transpose");
    expect(bEarly.trace[1]?.intraSwapIkiMs).toBe(12);
    expect(bEarly.trace[1]?.transposeCause).toBe("b_early");
    expect(bEarly.trace[2]?.transposeCause).toBe("b_early");

    // Case 2: a_late in "the end" -> 't'(0), 'e'(98), 'h'(116) [leadRatio=1.96, lagRatio=2.32]
    const aLateEvents: KeyEventV1_1[] = [
      { t: 0, d: 60, code: "KeyT", key: "t" },
      { t: 98, d: 60, code: "KeyE", key: "e" },
      { t: 116, d: 60, code: "KeyH", key: "h" },
      { t: 166, d: 60, code: "Space", key: " " },
      { t: 216, d: 60, code: "KeyE", key: "e" },
      { t: 266, d: 60, code: "KeyN", key: "n" },
      { t: 316, d: 60, code: "KeyD", key: "d" },
    ];
    const aLate = align(
      makeTestLog({ target: "the end", events: aLateEvents }),
    );
    expect(aLate.trace[1]?.error).toBe("transpose");
    expect(aLate.trace[1]?.intraSwapIkiMs).toBe(18);
    expect(aLate.trace[1]?.transposeCause).toBe("a_late");

    // Case 3: Word-boundary transposition right at timeout/abort with >=2 lookahead words:
    // target = "the end now later", typed "thee " (swapped space and 'e' of "end") then Tab abort!
    const wbSwapEvents: KeyEventV1_1[] = [
      { t: 0, d: 60, code: "KeyT", key: "t" },
      { t: 50, d: 60, code: "KeyH", key: "h" },
      { t: 100, d: 60, code: "KeyE", key: "e" },
      { t: 142, d: 60, code: "KeyE", key: "e" }, // arrived before Space
      { t: 155, d: 60, code: "Space", key: " " }, // Space arrived 13ms later
      { t: 230, d: 40, code: "Tab", key: "Tab" }, // abort trigger
    ];
    const wbSwap = align(
      makeTestLog({
        aborted: true,
        abortedAt: 230,
        target: "the end now later",
        events: wbSwapEvents,
      }),
    );
    expect(wbSwap.trace[3]?.error).toBe("transpose");
    expect(wbSwap.trace[3]?.isWordBoundary).toBe(true);
    expect(wbSwap.trace[3]?.intraSwapIkiMs).toBe(13);
    expect(wbSwap.trace[4]?.error).toBe("transpose");
    expect(wbSwap.trace[4]?.isWordBoundary).toBe(true);
    expect(wbSwap.trace[5]?.kind).toBe("other");
  });
});
