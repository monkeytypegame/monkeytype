import type {
  AlignedKeystroke,
  AlignedLog,
  ErrorKind,
  KeyEventV1_1,
  KeystrokeKind,
  Platform,
  RawLogV1_1,
  TransposeCause,
} from "./types";
import { estimatePollingQuantum, median, round1 } from "./math";

export const SPACE_TOKEN = "␣";

const MODIFIER_KEYS: ReadonlySet<string> = new Set([
  "Shift",
  "Alt",
  "Control",
  "Meta",
  "AltGraph",
  "CapsLock",
]);

const MODIFIER_CODES: ReadonlySet<string> = new Set([
  "ShiftLeft",
  "ShiftRight",
  "AltLeft",
  "AltRight",
  "ControlLeft",
  "ControlRight",
  "MetaLeft",
  "MetaRight",
  "CapsLock",
]);

type ActiveModifier = {
  key: string;
  releaseAt: number | null;
};

type BufferEntry = {
  traceIndex: number;
  key: string;
  isSpace: boolean;
  prevWordIdx: number;
  prevCharIdx: number;
  targetPos: number | null;
  transition: string | null;
  error: ErrorKind | null;
  t: number;
};

type ActiveRecovery = {
  triggerTraceIndex: number;
  triggerTime: number;
  triggerTargetPos: number;
  triggerTransition: string | null;
};

type PendingTranspose = {
  targetPos: number;
  firstTraceIndex: number;
  prevT: number | null;
  mode: "intra" | "word_end_space" | "space_word_start";
};

type CompletedTranspose = {
  firstTraceIndex: number;
  secondTraceIndex: number;
  prevT: number | null;
};

function isModifierEvent(event: KeyEventV1_1): boolean {
  return MODIFIER_KEYS.has(event.key) || MODIFIER_CODES.has(event.code);
}

function isBackspaceEvent(event: KeyEventV1_1): boolean {
  return event.key === "Backspace" || event.code === "Backspace";
}

function isPrintableChar(event: KeyEventV1_1): boolean {
  return event.key.length === 1;
}

function normalizeModifierKey(event: KeyEventV1_1): string {
  if (event.code.startsWith("Alt")) return "Alt";
  if (event.code.startsWith("Control")) return "Control";
  if (event.code.startsWith("Shift")) return "Shift";
  if (event.code.startsWith("Meta")) return "Meta";
  return event.key;
}

function isModifierHeld(
  activeModifiers: ReadonlyMap<string, ActiveModifier>,
  modKey: "Alt" | "Control" | "Shift" | "Meta",
  atTime: number,
): boolean {
  for (const mod of activeModifiers.values()) {
    if (
      mod.key === modKey &&
      (mod.releaseAt === null || mod.releaseAt >= atTime)
    ) {
      return true;
    }
  }
  return false;
}

function isWordDeleteAt(
  platform: Platform,
  activeModifiers: ReadonlyMap<string, ActiveModifier>,
  atTime: number,
): boolean {
  if (platform === "mac") {
    return isModifierHeld(activeModifiers, "Alt", atTime);
  }
  if (platform === "win" || platform === "linux") {
    return isModifierHeld(activeModifiers, "Control", atTime);
  }
  return false;
}

function isStopOnErrorLetter(stopOnError: string | boolean): boolean {
  return stopOnError === true || stopOnError === "letter";
}

/** Formats a single target character for transition keys (space -> "␣"). */
export function formatTransitionChar(ch: string): string {
  return ch === " " ? SPACE_TOKEN : ch;
}

/** Builds a transition key from two adjacent target characters. */
export function makeTransitionKey(from: string, to: string): string {
  return `${formatTransitionChar(from)}${formatTransitionChar(to)}`;
}

function computeTargetPos(
  wordStarts: readonly number[],
  wordIdx: number,
  charIdx: number,
): number | null {
  const start = wordStarts[wordIdx];
  if (start === undefined) {
    return null;
  }
  return start + charIdx;
}

function buildTransitionAt(
  target: string,
  targetPos: number | null,
  expected: string | null,
): { transition: string | null; isWordBoundary: boolean } {
  if (targetPos === null || targetPos <= 0 || expected === null) {
    return { transition: null, isWordBoundary: false };
  }
  const prevChar = target[targetPos - 1];
  if (prevChar === undefined) {
    return { transition: null, isWordBoundary: false };
  }
  const isWordBoundary = prevChar === " " || expected === " ";
  return {
    transition: makeTransitionKey(prevChar, expected),
    isWordBoundary,
  };
}

/**
 * Pre-pass to determine which raw event indices are later deleted by Backspace
 * or platform-aware word-delete. Allows deterministic lookahead without guessing
 * whether a mistyped keystroke will be immediately deleted.
 */
function computeDeletedEventIndices(
  events: readonly KeyEventV1_1[],
  platform: Platform,
  stopOnLetter: boolean,
): Set<number> {
  const deleted = new Set<number>();
  if (stopOnLetter) {
    return deleted;
  }
  const activeModifiers = new Map<string, ActiveModifier>();
  const stack: { eventIndex: number; isSpace: boolean }[] = [];

  for (let i = 0; i < events.length; i += 1) {
    const event = events[i];
    if (event === undefined) {
      continue;
    }

    if (isModifierEvent(event)) {
      activeModifiers.set(event.code, {
        key: normalizeModifierKey(event),
        releaseAt: event.d !== null ? event.t + event.d : null,
      });
      continue;
    }

    if (isBackspaceEvent(event)) {
      if (isWordDeleteAt(platform, activeModifiers, event.t)) {
        while (stack.length > 0 && stack[stack.length - 1]?.isSpace === true) {
          const popped = stack.pop();
          if (popped !== undefined) deleted.add(popped.eventIndex);
        }
        while (stack.length > 0 && stack[stack.length - 1]?.isSpace === false) {
          const popped = stack.pop();
          if (popped !== undefined) deleted.add(popped.eventIndex);
        }
      } else {
        const popped = stack.pop();
        if (popped !== undefined) {
          deleted.add(popped.eventIndex);
        }
      }
      continue;
    }

    if (isPrintableChar(event)) {
      const isSpace = event.key === " ";
      // Monkeytype Space at char 0 (empty buffer or right after space) is a no-op
      // and never enters the edit buffer.
      if (
        isSpace &&
        (stack.length === 0 || stack[stack.length - 1]?.isSpace === true)
      ) {
        continue;
      }
      stack.push({ eventIndex: i, isSpace });
    }
  }

  return deleted;
}

/** Finds the next character event after startIdx, optionally skipping deleted events. */
function findNextCharEvent(
  events: readonly KeyEventV1_1[],
  startIdx: number,
  deletedIndices: ReadonlySet<number>,
  survivingOnly: boolean,
): { index: number; event: KeyEventV1_1 } | null {
  for (let j = startIdx + 1; j < events.length; j += 1) {
    const ev = events[j];
    if (ev === undefined || isModifierEvent(ev)) {
      continue;
    }
    if (survivingOnly && deletedIndices.has(j)) {
      continue;
    }
    if (isBackspaceEvent(ev)) {
      if (!survivingOnly) {
        return null;
      }
      continue;
    }
    if (isPrintableChar(ev)) {
      return { index: j, event: ev };
    }
  }
  return null;
}

function updateRecoveryFromPopped(
  poppedItems: readonly BufferEntry[],
  trace: AlignedKeystroke[],
  current: ActiveRecovery | null,
): ActiveRecovery | null {
  let recovery = current;
  for (const item of poppedItems) {
    const traceItem = trace[item.traceIndex];
    if (traceItem !== undefined) {
      traceItem.wasDeleted = true;
    }
    if (item.error === null || item.targetPos === null) {
      continue;
    }
    if (recovery === null || item.targetPos <= recovery.triggerTargetPos) {
      recovery = {
        triggerTraceIndex: item.traceIndex,
        triggerTime: item.t,
        triggerTargetPos: item.targetPos,
        triggerTransition: item.transition,
      };
    }
  }
  return recovery;
}

type MismatchResolution = {
  error: ErrorKind;
  charDelta: number;
  pendingTransposeTargetPos: number | null;
};

function resolveIntraWordMismatch(
  key: string,
  expChar: string | null,
  currentWord: string,
  charIdx: number,
  targetPos: number | null,
  events: readonly KeyEventV1_1[],
  eventIndex: number,
  deletedIndices: ReadonlySet<number>,
): MismatchResolution {
  const nextCharInWord = currentWord[charIdx + 1];
  const nextRawChar = findNextCharEvent(
    events,
    eventIndex,
    deletedIndices,
    false,
  );

  if (
    nextCharInWord !== undefined &&
    key === nextCharInWord &&
    nextRawChar?.event.key === expChar
  ) {
    return {
      error: "transpose",
      charDelta: 1,
      pendingTransposeTargetPos: targetPos !== null ? targetPos + 1 : null,
    };
  }

  if (deletedIndices.has(eventIndex)) {
    return { error: "sub", charDelta: 1, pendingTransposeTargetPos: null };
  }

  const nextSurviving = findNextCharEvent(
    events,
    eventIndex,
    deletedIndices,
    true,
  );
  const afterNextSurviving =
    nextSurviving !== null
      ? findNextCharEvent(events, nextSurviving.index, deletedIndices, true)
      : null;

  const nextExpectedAfterSkip = currentWord[charIdx + 2];
  const confirmsSkip =
    nextCharInWord !== undefined &&
    key === nextCharInWord &&
    (nextExpectedAfterSkip !== undefined
      ? nextSurviving?.event.key === nextExpectedAfterSkip
      : nextSurviving === null || nextSurviving.event.key === " ");

  if (confirmsSkip) {
    return { error: "skip", charDelta: 2, pendingTransposeTargetPos: null };
  }

  const confirmsInsertion =
    expChar !== null &&
    nextSurviving?.event.key === expChar &&
    (nextCharInWord !== undefined
      ? afterNextSurviving?.event.key === nextCharInWord
      : afterNextSurviving === null || afterNextSurviving.event.key === " ");

  if (confirmsInsertion) {
    return { error: "ins", charDelta: 0, pendingTransposeTargetPos: null };
  }

  return { error: "sub", charDelta: 1, pendingTransposeTargetPos: null };
}

function classifyTransposeCause(
  firstT: number,
  secondT: number,
  prevT: number | null,
  baselineIkiMs: number | null,
): TransposeCause {
  if (prevT === null || baselineIkiMs === null || baselineIkiMs <= 0) {
    return "ambiguous";
  }
  const leadRatio = (firstT - prevT) / baselineIkiMs;
  const lagRatio = (secondT - prevT) / baselineIkiMs;
  // Normal schedule: 'a' at 1*M, 'b' at 2*M.
  // Compare how late 'a' arrived vs how early 'b' fired.
  const delayOfA = lagRatio - 1;
  const earlinessOfB = 2 - leadRatio;
  if (Math.abs(delayOfA - earlinessOfB) < 0.15) {
    return "ambiguous";
  }
  return delayOfA > earlinessOfB ? "a_late" : "b_early";
}

function matchesPendingTranspose(
  pending: PendingTranspose | null,
  currentPos: number | null,
): pending is PendingTranspose {
  return (
    pending !== null && currentPos !== null && pending.targetPos === currentPos
  );
}

/**
 * Deterministically aligns a RawLogV1_1 event stream against log.target.
 *
 * Handles rollover/flight times, zero-IKI chords, modifiers, Backspace and
 * platform-aware word-delete (Alt+Backspace on mac, Ctrl+Backspace on win/linux),
 * transpositions, substitutions, insertions, skips, extra chars, delayed
 * corrections with full errRecoveryMs attribution, aborted runs, and
 * timed-mode truncated targets.
 */
export function align(log: RawLogV1_1): AlignedLog {
  const { target, events, platform } = log;
  const stopOnLetter = isStopOnErrorLetter(log.settings.stopOnError);

  const targetWords = target.length > 0 ? target.split(" ") : [];
  const wordStarts: number[] = [];
  let offset = 0;
  for (const word of targetWords) {
    wordStarts.push(offset);
    offset += word.length + 1;
  }

  const deletedIndices = computeDeletedEventIndices(
    events,
    platform,
    stopOnLetter,
  );

  const activeModifiers = new Map<string, ActiveModifier>();
  const buffer: BufferEntry[] = [];
  const trace: AlignedKeystroke[] = [];

  let wordIdx = 0;
  let charIdx = 0;
  let maxWordReached = targetWords.length > 0 && events.length > 0 ? 0 : -1;
  let prevNonMod: {
    t: number;
    d: number | null;
    code: string;
    kind: KeystrokeKind;
  } | null = null;
  let activeRecovery: ActiveRecovery | null = null;
  let pendingTranspose: PendingTranspose | null = null;
  const completedTranspositions: CompletedTranspose[] = [];
  let lastWasEdit = false;

  let typedChars = 0;
  let errorCount = 0;
  let backspaceCount = 0;
  let wordDeleteCount = 0;
  let rolloverCount = 0;
  let rolloverEligibleCount = 0;
  const positiveCharIkis: number[] = [];
  const cleanPositiveCharIkis: number[] = [];
  const allPositiveIkis: number[] = [];

  for (let i = 0; i < events.length; i += 1) {
    const event = events[i];
    if (event === undefined) {
      continue;
    }

    // 1. Modifier event: update held-modifier map without disturbing typing alignment.
    if (isModifierEvent(event)) {
      activeModifiers.set(event.code, {
        key: normalizeModifierKey(event),
        releaseAt: event.d !== null ? event.t + event.d : null,
      });
      trace.push({
        eventIndex: i,
        t: event.t,
        d: event.d,
        code: event.code,
        key: event.key,
        kind: "modifier",
        ikiMs: null,
        overlapMs: null,
        flightMs: null,
        prevCode: null,
        targetPos: null,
        wordIndex: null,
        expected: null,
        transition: null,
        isWordBoundary: false,
        error: null,
        omittedChar: null,
        bridgeIkiMs: null,
        intraSwapIkiMs: null,
        transposeCause: null,
        errRecoveryMs: null,
        isRecovery: false,
        wasDeleted: false,
      });
      continue;
    }

    // Compute IKI / rollover / flight against previous non-modifier keydown.
    const ikiMs = prevNonMod !== null ? round1(event.t - prevNonMod.t) : null;
    const overlapMs =
      prevNonMod !== null && prevNonMod.d !== null && ikiMs !== null
        ? round1(prevNonMod.d - ikiMs)
        : null;
    const flightMs =
      prevNonMod !== null && prevNonMod.d !== null && ikiMs !== null
        ? round1(ikiMs - prevNonMod.d)
        : null;
    const prevCode = prevNonMod?.code ?? null;

    if (ikiMs !== null && ikiMs > 0) {
      allPositiveIkis.push(ikiMs);
    }

    // 2. Backspace / platform-aware word-delete.
    if (isBackspaceEvent(event)) {
      const wordDel = isWordDeleteAt(platform, activeModifiers, event.t);
      const kind: KeystrokeKind = wordDel ? "word_delete" : "backspace";
      if (wordDel) {
        wordDeleteCount += 1;
      } else {
        backspaceCount += 1;
      }

      const poppedItems: BufferEntry[] = [];
      if (wordDel) {
        while (
          buffer.length > 0 &&
          buffer[buffer.length - 1]?.isSpace === true
        ) {
          const item = buffer.pop();
          if (item !== undefined) poppedItems.push(item);
        }
        while (
          buffer.length > 0 &&
          buffer[buffer.length - 1]?.isSpace === false
        ) {
          const item = buffer.pop();
          if (item !== undefined) poppedItems.push(item);
        }
      } else {
        const item = buffer.pop();
        if (item !== undefined) {
          poppedItems.push(item);
        }
      }

      if (poppedItems.length > 0) {
        // Earliest popped item is the last element of poppedItems.
        const earliest = poppedItems[poppedItems.length - 1];
        if (earliest !== undefined) {
          wordIdx = earliest.prevWordIdx;
          charIdx = earliest.prevCharIdx;
        }
        activeRecovery = updateRecoveryFromPopped(
          poppedItems,
          trace,
          activeRecovery,
        );
      }

      pendingTranspose = null;
      lastWasEdit = true;

      trace.push({
        eventIndex: i,
        t: event.t,
        d: event.d,
        code: event.code,
        key: event.key,
        kind,
        ikiMs,
        overlapMs,
        flightMs,
        prevCode,
        targetPos: computeTargetPos(wordStarts, wordIdx, charIdx),
        wordIndex: wordIdx < targetWords.length ? wordIdx : null,
        expected: null,
        transition: null,
        isWordBoundary: false,
        error: null,
        omittedChar: null,
        bridgeIkiMs: null,
        intraSwapIkiMs: null,
        transposeCause: null,
        errRecoveryMs: null,
        isRecovery: true,
        wasDeleted: false,
      });

      prevNonMod = { t: event.t, d: event.d, code: event.code, kind };
      continue;
    }

    // 3. Non-printable non-modifier control keys (Tab, Escape, Enter, Arrows, etc.).
    if (!isPrintableChar(event)) {
      trace.push({
        eventIndex: i,
        t: event.t,
        d: event.d,
        code: event.code,
        key: event.key,
        kind: "other",
        ikiMs,
        overlapMs,
        flightMs,
        prevCode,
        targetPos: null,
        wordIndex: null,
        expected: null,
        transition: null,
        isWordBoundary: false,
        error: null,
        omittedChar: null,
        bridgeIkiMs: null,
        intraSwapIkiMs: null,
        transposeCause: null,
        errRecoveryMs: null,
        isRecovery: false,
        wasDeleted: false,
      });
      continue;
    }

    // 4. Printable character keystroke.
    typedChars += 1;
    if (wordIdx < targetWords.length && wordIdx > maxWordReached) {
      maxWordReached = wordIdx;
    }

    const prevWordIdx = wordIdx;
    const prevCharIdx = charIdx;
    const currentWord = targetWords[wordIdx];
    const isSpace = event.key === " ";

    let targetPos: number | null = null;
    let expected: string | null = null;
    let error: ErrorKind | null = null;
    let pushToBuffer = true;
    let isNoOpSpace = false;

    const currentPos = computeTargetPos(wordStarts, wordIdx, charIdx);

    if (
      !stopOnLetter &&
      matchesPendingTranspose(pendingTranspose, currentPos)
    ) {
      // Complete second half of an adjacent transposition (intra-word or word-boundary).
      targetPos = currentPos;
      if (pendingTranspose.mode === "word_end_space") {
        expected = " ";
        wordIdx += 1;
        charIdx = 0;
      } else {
        expected = currentWord?.[charIdx] ?? null;
        charIdx += 1;
      }
      error = "transpose";
      completedTranspositions.push({
        firstTraceIndex: pendingTranspose.firstTraceIndex,
        secondTraceIndex: i,
        prevT: pendingTranspose.prevT,
      });
      pendingTranspose = null;
    } else if (currentWord === undefined) {
      // Past end of target text.
      error = "extra";
      targetPos = null;
      expected = null;
    } else if (stopOnLetter) {
      // Stop-on-error letter mode: cursor advances only when key matches expected.
      const expChar =
        charIdx < currentWord.length
          ? (currentWord[charIdx] ?? null)
          : wordIdx + 1 < targetWords.length
            ? " "
            : null;
      targetPos = currentPos;
      expected = expChar;

      if (expChar !== null && event.key === expChar) {
        error = null;
        if (expChar === " ") {
          wordIdx += 1;
          charIdx = 0;
        } else {
          charIdx += 1;
        }
      } else {
        error = expChar === null ? "extra" : "sub";
        pushToBuffer = false;
      }
    } else if (isSpace) {
      if (charIdx === 0) {
        // Monkeytype Space rule: Space at char 0 of a word is a no-op.
        isNoOpSpace = true;
        pushToBuffer = false;
        targetPos = null;
        expected = null;
        error = null;
      } else if (wordIdx + 1 < targetWords.length) {
        const nextRawChar = findNextCharEvent(events, i, deletedIndices, false);
        const isWordEndSwap =
          charIdx === currentWord.length - 1 &&
          nextRawChar?.event.key === currentWord[charIdx];

        if (isWordEndSwap) {
          // Swapped last letter of word and trailing space (e.g., "th e" for "the ").
          targetPos = currentPos;
          expected = currentWord[charIdx] ?? null;
          error = "transpose";
          pendingTranspose = {
            targetPos: currentPos !== null ? currentPos + 1 : -1,
            firstTraceIndex: i,
            prevT: prevNonMod?.t ?? null,
            mode: "word_end_space",
          };
          charIdx += 1;
        } else if (charIdx >= currentWord.length) {
          // Exact inter-word space (or space finishing word after extra chars).
          targetPos = computeTargetPos(wordStarts, wordIdx, currentWord.length);
          expected = " ";
          error = null;
          wordIdx += 1;
          charIdx = 0;
        } else {
          // Monkeytype mid-word Space: jumps to next word, omitting remaining chars.
          targetPos = currentPos;
          expected = currentWord[charIdx] ?? null;
          error = "skip";
          wordIdx += 1;
          charIdx = 0;
        }
      } else {
        // Space on the final word (no trailing space expected).
        targetPos = null;
        expected = null;
        error = "extra";
        charIdx += 1;
      }
    } else if (charIdx < currentWord.length) {
      // Non-space character inside current word.
      const expChar = currentWord[charIdx] ?? null;
      targetPos = currentPos;
      expected = expChar;

      if (event.key === expChar) {
        error = null;
        charIdx += 1;
      } else {
        const res = resolveIntraWordMismatch(
          event.key,
          expChar,
          currentWord,
          charIdx,
          targetPos,
          events,
          i,
          deletedIndices,
        );
        error = res.error;
        charIdx += res.charDelta;
        if (res.pendingTransposeTargetPos !== null) {
          pendingTranspose = {
            targetPos: res.pendingTransposeTargetPos,
            firstTraceIndex: i,
            prevT: prevNonMod?.t ?? null,
            mode: "intra",
          };
        }
      }
    } else {
      // Non-space character past end of current word where space was expected.
      const nextWord = targetWords[wordIdx + 1];
      const nextRawChar = findNextCharEvent(events, i, deletedIndices, false);
      const isSpaceWordStartSwap =
        charIdx === currentWord.length &&
        nextWord !== undefined &&
        event.key === nextWord[0] &&
        nextRawChar?.event.key === " ";

      if (isSpaceWordStartSwap) {
        // Swapped inter-word space and first char of next word (e.g., "thee nd" for "the end").
        const spacePos = computeTargetPos(
          wordStarts,
          wordIdx,
          currentWord.length,
        );
        targetPos = spacePos;
        expected = " ";
        error = "transpose";
        pendingTranspose = {
          targetPos: spacePos !== null ? spacePos + 1 : -1,
          firstTraceIndex: i,
          prevT: prevNonMod?.t ?? null,
          mode: "space_word_start",
        };
        wordIdx += 1;
        charIdx = 0;
      } else {
        const isCurrentDeleted = deletedIndices.has(i);
        const nextSurviving = !isCurrentDeleted
          ? findNextCharEvent(events, i, deletedIndices, true)
          : null;

        const confirmsSkippedSpace =
          !isCurrentDeleted &&
          charIdx === currentWord.length &&
          nextWord !== undefined &&
          event.key === nextWord[0] &&
          (nextWord.length === 1
            ? nextSurviving === null || nextSurviving.event.key === " "
            : nextSurviving?.event.key === nextWord[1]);

        if (confirmsSkippedSpace) {
          targetPos = computeTargetPos(wordStarts, wordIdx, currentWord.length);
          expected = " ";
          error = "skipped_space";
          wordIdx += 1;
          charIdx = 1;
        } else {
          const isFirstExtra =
            charIdx === currentWord.length && wordIdx + 1 < targetWords.length;
          targetPos = isFirstExtra
            ? computeTargetPos(wordStarts, wordIdx, currentWord.length)
            : null;
          expected = isFirstExtra ? " " : null;
          error = "extra";
          charIdx += 1;
        }
      }
    }

    const { transition, isWordBoundary } = buildTransitionAt(
      target,
      targetPos,
      expected,
    );

    const isOmission = error === "skip" || error === "skipped_space";
    const omittedChar = isOmission ? expected : null;
    const bridgeIkiMs = isOmission ? ikiMs : null;

    // Recovery state accounting.
    let isRecovery = false;
    if (activeRecovery !== null && !isNoOpSpace) {
      if (
        error === null &&
        targetPos !== null &&
        targetPos >= activeRecovery.triggerTargetPos
      ) {
        // Mistake has been cleanly corrected! Attribute full recovery duration.
        const triggerTrace = trace[activeRecovery.triggerTraceIndex];
        if (triggerTrace !== undefined) {
          triggerTrace.errRecoveryMs = round1(
            event.t - activeRecovery.triggerTime,
          );
        }
        isRecovery = true;
        activeRecovery = null;
      } else {
        // Still retyping up to or struggling at the errored position.
        isRecovery = true;
      }
    } else if (lastWasEdit && !isNoOpSpace) {
      // Immediately follows a false-alarm Backspace/word-delete: don't pollute clean IKI.
      isRecovery = true;
    }

    // In stop-on-error letter mode, an error opens a recovery episode immediately.
    if (stopOnLetter && error !== null && targetPos !== null) {
      activeRecovery ??= {
        triggerTraceIndex: i,
        triggerTime: event.t,
        triggerTargetPos: targetPos,
        triggerTransition: transition,
      };
    }

    if (error !== null) {
      errorCount += 1;
    }

    if (!isNoOpSpace && !isRecovery && ikiMs !== null && ikiMs > 0) {
      positiveCharIkis.push(ikiMs);
      if (error === null) {
        cleanPositiveCharIkis.push(ikiMs);
      }
    }
    if (!isNoOpSpace && !isRecovery && overlapMs !== null) {
      rolloverEligibleCount += 1;
      if (overlapMs > 0) {
        rolloverCount += 1;
      }
    }

    const traceEntry: AlignedKeystroke = {
      eventIndex: i,
      t: event.t,
      d: event.d,
      code: event.code,
      key: event.key,
      kind: "char",
      ikiMs,
      overlapMs,
      flightMs,
      prevCode,
      targetPos,
      wordIndex: prevWordIdx < targetWords.length ? prevWordIdx : null,
      expected,
      transition,
      isWordBoundary,
      error,
      omittedChar,
      bridgeIkiMs,
      intraSwapIkiMs: null,
      transposeCause: null,
      errRecoveryMs: null,
      isRecovery,
      wasDeleted: false,
    };
    trace.push(traceEntry);

    if (pushToBuffer) {
      buffer.push({
        traceIndex: i,
        key: event.key,
        isSpace,
        prevWordIdx,
        prevCharIdx,
        targetPos,
        transition,
        error,
        t: event.t,
      });
    }

    if (!isNoOpSpace) {
      lastWasEdit = false;
      prevNonMod = { t: event.t, d: event.d, code: event.code, kind: "char" };
    }
  }

  // Post-pass: annotate completed adjacent transpositions with intraSwapIkiMs & transposeCause.
  const medianIkiMs = median(positiveCharIkis);
  const cleanBaselineIkiMs = median(cleanPositiveCharIkis) ?? medianIkiMs;
  for (const pair of completedTranspositions) {
    const first = trace[pair.firstTraceIndex];
    const second = trace[pair.secondTraceIndex];
    if (first === undefined || second === undefined) {
      continue;
    }
    const intraSwapIkiMs = round1(second.t - first.t);
    const cause = classifyTransposeCause(
      first.t,
      second.t,
      pair.prevT,
      cleanBaselineIkiMs,
    );
    first.intraSwapIkiMs = intraSwapIkiMs;
    first.transposeCause = cause;
    second.intraSwapIkiMs = intraSwapIkiMs;
    second.transposeCause = cause;
  }

  let correctChars = 0;
  for (const item of trace) {
    if (
      item.kind === "char" &&
      item.targetPos !== null &&
      item.error === null &&
      !item.wasDeleted
    ) {
      correctChars += 1;
    }
  }

  const firstT = events[0]?.t ?? 0;
  const lastT = events[events.length - 1]?.t ?? 0;
  const activeDurationMs =
    events.length > 0 ? round1(Math.max(0, lastT - firstT)) : 0;

  const aligned: AlignedLog = {
    logId: log.logId,
    aborted: log.aborted,
    startedAt: log.startedAt,
    previewMs: log.previewMs,
    platform: log.platform,
    settings: log.settings,
    goal: log.goal,
    target: log.target,
    trace,
    summary: {
      totalEvents: events.length,
      typedChars,
      correctChars,
      errorCount,
      backspaceCount,
      wordDeleteCount,
      activeDurationMs,
      medianIkiMs,
      rolloverCount,
      rolloverEligibleCount,
      attemptedWords: maxWordReached >= 0 ? maxWordReached + 1 : 0,
      totalTargetWords: targetWords.length,
      estimatedPollingQuantumMs: estimatePollingQuantum(allPositiveIkis),
    },
  };
  if (log.resultId !== undefined) {
    aligned.resultId = log.resultId;
  }
  if (log.abortedAt !== undefined) {
    aligned.abortedAt = log.abortedAt;
  }
  return aligned;
}
