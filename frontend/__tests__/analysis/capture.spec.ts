import {
  isValidUlid,
  validateRawLogV1_1,
  type RawLogV1_1,
} from "@monkeytype/analysis";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildTargetText,
  detectPlatform,
  KeystrokeCaptureController,
  type CaptureRunMeta,
  type TargetWordLike,
} from "../../src/ts/analysis/capture";
import {
  createGoal,
  resetGoalsStoreForTesting,
} from "../../src/ts/analysis/goals";
import {
  createAnalysisStorage,
  MemoryAnalysisDriver,
} from "../../src/ts/analysis/storage";

function makeKeyEvent(
  type: "keydown" | "keyup",
  opts: {
    code: string;
    key: string;
    timeStamp: number;
    repeat?: boolean;
  },
): KeyboardEvent {
  return {
    type,
    code: opts.code,
    key: opts.key,
    timeStamp: opts.timeStamp,
    repeat: opts.repeat ?? false,
  } as unknown as KeyboardEvent;
}

function makeWords(list: string[], stripLastCommit = false): TargetWordLike[] {
  return list.map((w, idx) => {
    const commit = stripLastCommit && idx === list.length - 1 ? "" : " ";
    return {
      text: w,
      commit,
      textWithCommit: w + commit,
    };
  });
}

function makeMeta(overrides?: Partial<CaptureRunMeta>): CaptureRunMeta {
  return {
    testContext: {
      mode: "words",
      mode2: 10,
      language: "english",
      punctuation: false,
      numbers: false,
      layout: "default",
    },
    settings: {
      stopOnError: "off",
      blindMode: false,
      lazyMode: false,
      layout: "default",
      source: "free",
    },
    target: "the end now",
    aborted: false,
    ...overrides,
  };
}

describe("analysis/capture", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetGoalsStoreForTesting();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("records event.timeStamp at 0.1 ms precision without calling performance.now()", async () => {
    const perfSpy = vi.spyOn(performance, "now").mockImplementation(() => {
      throw new Error("performance.now() must never be called by capture");
    });

    const driver = new MemoryAnalysisDriver();
    const storage = createAnalysisStorage(driver);
    const sealed: RawLogV1_1[] = [];
    const controller = new KeystrokeCaptureController({
      storage,
      appVersion: "26.43.0",
      platform: "mac",
      nowEpochMs: () => 1795900000000,
      onLogSealed: (log) => sealed.push(log),
    });

    controller.markWordsRendered(1000.04);

    controller.handleKeyDown(
      makeKeyEvent("keydown", { code: "KeyT", key: "t", timeStamp: 1412.56 }),
    );
    controller.handleKeyDown(
      makeKeyEvent("keydown", { code: "KeyH", key: "h", timeStamp: 1460.88 }),
    );
    controller.handleKeyUp(
      makeKeyEvent("keyup", { code: "KeyT", key: "t", timeStamp: 1474.68 }),
    );
    controller.handleKeyDown(
      makeKeyEvent("keydown", { code: "KeyE", key: "e", timeStamp: 1504.27 }),
    );
    controller.handleKeyUp(
      makeKeyEvent("keyup", { code: "KeyH", key: "h", timeStamp: 1516.31 }),
    );
    controller.handleKeyUp(
      makeKeyEvent("keyup", { code: "KeyE", key: "e", timeStamp: 1575.09 }),
    );

    const logId = controller.finishRun(makeMeta({ target: "the" }));
    await controller.flushPendingSaves();

    expect(perfSpy).not.toHaveBeenCalled();
    expect(logId).not.toBeNull();
    expect(isValidUlid(logId ?? "")).toBe(true);
    expect(sealed).toHaveLength(1);

    const log = sealed[0];
    expect(log).toBeDefined();
    if (log === undefined) return;
    expect(validateRawLogV1_1(log).ok).toBe(true);
    expect(log.clock).toBe("event.timeStamp");
    expect(log.previewMs).toBe(412.5);
    expect(log.platform).toBe("mac");
    expect(log.appVersion).toBe("26.43.0");
    expect(log.events).toEqual([
      { t: 0, d: 62.1, code: "KeyT", key: "t" },
      { t: 48.3, d: 55.4, code: "KeyH", key: "h" },
      { t: 91.7, d: 70.8, code: "KeyE", key: "e" },
    ]);
  });

  it("drops e.repeat for regular and modifier keys, but NEVER drops e.repeat for Backspace", async () => {
    const storage = createAnalysisStorage(new MemoryAnalysisDriver());
    const sealed: RawLogV1_1[] = [];
    const controller = new KeystrokeCaptureController({
      storage,
      platform: "mac",
      onLogSealed: (log) => sealed.push(log),
    });

    controller.handleKeyDown(
      makeKeyEvent("keydown", { code: "KeyA", key: "a", timeStamp: 100.0 }),
    );
    // Regular repeat -> dropped
    controller.handleKeyDown(
      makeKeyEvent("keydown", {
        code: "KeyA",
        key: "a",
        timeStamp: 200.0,
        repeat: true,
      }),
    );
    controller.handleKeyUp(
      makeKeyEvent("keyup", { code: "KeyA", key: "a", timeStamp: 210.0 }),
    );

    // Modifier + modifier repeat -> repeat dropped
    controller.handleKeyDown(
      makeKeyEvent("keydown", {
        code: "ShiftLeft",
        key: "Shift",
        timeStamp: 220.0,
      }),
    );
    controller.handleKeyDown(
      makeKeyEvent("keydown", {
        code: "ShiftLeft",
        key: "Shift",
        timeStamp: 250.0,
        repeat: true,
      }),
    );
    controller.handleKeyUp(
      makeKeyEvent("keyup", {
        code: "ShiftLeft",
        key: "Shift",
        timeStamp: 280.0,
      }),
    );

    // Backspace + repeated Backspace -> NEVER dropped; initial press keeps true hold d
    controller.handleKeyDown(
      makeKeyEvent("keydown", {
        code: "Backspace",
        key: "Backspace",
        timeStamp: 300.0,
      }),
    );
    controller.handleKeyDown(
      makeKeyEvent("keydown", {
        code: "Backspace",
        key: "Backspace",
        timeStamp: 500.0,
        repeat: true,
      }),
    );
    controller.handleKeyDown(
      makeKeyEvent("keydown", {
        code: "Backspace",
        key: "Backspace",
        timeStamp: 530.0,
        repeat: true,
      }),
    );
    controller.handleKeyUp(
      makeKeyEvent("keyup", {
        code: "Backspace",
        key: "Backspace",
        timeStamp: 550.0,
      }),
    );

    controller.finishRun(makeMeta({ target: "a" }));
    await controller.flushPendingSaves();

    expect(sealed).toHaveLength(1);
    const log = sealed[0];
    expect(log).toBeDefined();
    if (log === undefined) return;
    expect(validateRawLogV1_1(log).ok).toBe(true);
    expect(log.events).toEqual([
      { t: 0, d: 110, code: "KeyA", key: "a" },
      { t: 120, d: 60, code: "ShiftLeft", key: "Shift" },
      { t: 200, d: 250, code: "Backspace", key: "Backspace" },
      { t: 400, d: null, code: "Backspace", key: "Backspace", repeat: true },
      { t: 430, d: null, code: "Backspace", key: "Backspace", repeat: true },
    ]);
  });

  it("captures pre-start held modifiers (Shift+T) and emulatedLayout post-emulation chars", async () => {
    const storage = createAnalysisStorage(new MemoryAnalysisDriver());
    const sealed: RawLogV1_1[] = [];
    const controller = new KeystrokeCaptureController({
      storage,
      platform: "linux",
      onLogSealed: (log) => sealed.push(log),
    });

    // Shift held before first letter
    controller.handleKeyDown(
      makeKeyEvent("keydown", {
        code: "ShiftLeft",
        key: "Shift",
        timeStamp: 500.0,
      }),
    );
    const evDvorak = makeKeyEvent("keydown", {
      code: "KeyK",
      key: "K",
      timeStamp: 530.5,
    });
    controller.handleKeyDown(evDvorak);
    // Layout emulator maps physical KeyK -> produced 'T'
    controller.patchEmulatedKey(evDvorak, "T");

    controller.handleKeyUp(
      makeKeyEvent("keyup", {
        code: "ShiftLeft",
        key: "Shift",
        timeStamp: 580.0,
      }),
    );
    controller.handleKeyUp(
      makeKeyEvent("keyup", { code: "KeyK", key: "K", timeStamp: 590.5 }),
    );

    controller.finishRun(
      makeMeta({
        target: "T",
        settings: {
          stopOnError: "off",
          blindMode: false,
          lazyMode: false,
          layout: "dvorak",
        },
        testContext: {
          mode: "words",
          mode2: 10,
          language: "english",
          layout: "dvorak",
        },
      }),
    );
    await controller.flushPendingSaves();

    expect(sealed).toHaveLength(1);
    const log = sealed[0];
    expect(log).toBeDefined();
    if (log === undefined) return;
    expect(validateRawLogV1_1(log).ok).toBe(true);
    expect(log.settings.emulatedLayout).toBe("dvorak");
    expect(log.events).toEqual([
      { t: 0, d: 80, code: "ShiftLeft", key: "Shift" },
      { t: 30.5, d: 60, code: "KeyK", key: "T" },
    ]);
  });

  it("waits up to ~250ms post-finish grace window, resolves early on keyup, or seals with d: null on timeout/blur", async () => {
    const storage = createAnalysisStorage(new MemoryAnalysisDriver());
    const sealed: RawLogV1_1[] = [];
    const controller = new KeystrokeCaptureController({
      storage,
      finishGraceMs: 250,
      onLogSealed: (log) => sealed.push(log),
    });

    // Case 1: resolves early when held key releases at 80ms
    controller.handleKeyDown(
      makeKeyEvent("keydown", { code: "KeyA", key: "a", timeStamp: 100.0 }),
    );
    controller.finishRun(makeMeta({ target: "a" }));
    expect(controller.getPendingGraceCount()).toBe(1);
    expect(sealed).toHaveLength(0);

    vi.advanceTimersByTime(80);
    controller.handleKeyUp(
      makeKeyEvent("keyup", { code: "KeyA", key: "a", timeStamp: 180.0 }),
    );
    await controller.flushPendingSaves();
    expect(controller.getPendingGraceCount()).toBe(0);
    expect(sealed).toHaveLength(1);
    expect(sealed[0]?.events[0]?.d).toBe(80);

    // Case 2: still held past 250ms -> seals with d: null (never fabricated!)
    controller.handleKeyDown(
      makeKeyEvent("keydown", { code: "KeyB", key: "b", timeStamp: 500.0 }),
    );
    controller.finishRun(makeMeta({ target: "b" }));
    expect(controller.getPendingGraceCount()).toBe(1);

    vi.advanceTimersByTime(249);
    expect(sealed).toHaveLength(1);

    vi.advanceTimersByTime(1);
    await controller.flushPendingSaves();
    expect(controller.getPendingGraceCount()).toBe(0);
    expect(sealed).toHaveLength(2);
    expect(sealed[1]?.events[0]?.d).toBeNull();

    // Case 3: window blur seals immediately with d: null
    controller.handleKeyDown(
      makeKeyEvent("keydown", { code: "KeyC", key: "c", timeStamp: 900.0 }),
    );
    controller.finishRun(makeMeta({ target: "c" }));
    expect(controller.getPendingGraceCount()).toBe(1);
    controller.handleWindowBlur();
    await controller.flushPendingSaves();
    expect(controller.getPendingGraceCount()).toBe(0);
    expect(sealed).toHaveLength(3);
    expect(sealed[2]?.events[0]?.d).toBeNull();
  });

  it("attaches resultId cleanly both before and after grace-window sealing", async () => {
    const storage = createAnalysisStorage(new MemoryAnalysisDriver());
    const controller = new KeystrokeCaptureController({
      storage,
      finishGraceMs: 250,
    });

    // Attach while still in grace window
    controller.handleKeyDown(
      makeKeyEvent("keydown", { code: "KeyA", key: "a", timeStamp: 100.0 }),
    );
    const logId1 = controller.finishRun(makeMeta({ target: "a" }));
    expect(logId1).not.toBeNull();
    if (logId1 === null) return;
    const attachedEarly = await controller.attachResultId(logId1, "res_early");
    expect(attachedEarly).toBe(true);
    controller.handleKeyUp(
      makeKeyEvent("keyup", { code: "KeyA", key: "a", timeStamp: 150.0 }),
    );
    await controller.flushPendingSaves();
    const saved1 = await storage.getLogById(logId1);
    expect(saved1?.resultId).toBe("res_early");

    // Attach after already sealed & persisted to storage
    controller.handleKeyDown(
      makeKeyEvent("keydown", { code: "KeyB", key: "b", timeStamp: 200.0 }),
    );
    controller.handleKeyUp(
      makeKeyEvent("keyup", { code: "KeyB", key: "b", timeStamp: 240.0 }),
    );
    const logId2 = controller.finishRun(makeMeta({ target: "b" }));
    expect(logId2).not.toBeNull();
    if (logId2 === null) return;
    await controller.flushPendingSaves();
    const attachedLate = await controller.attachResultId(logId2, "res_late");
    expect(attachedLate).toBe(true);
    const saved2 = await storage.getLogById(logId2);
    expect(saved2?.resultId).toBe("res_late");
  });

  it("enforces >=3 non-modifier key floor on aborted runs and waits post-abort grace window", async () => {
    const storage = createAnalysisStorage(new MemoryAnalysisDriver());
    const sealed: RawLogV1_1[] = [];
    const controller = new KeystrokeCaptureController({
      storage,
      abortGraceMs: 200,
      onLogSealed: (log) => sealed.push(log),
    });

    // 2 non-modifier keys + 1 Shift modifier -> still < 3 non-modifier keys -> discarded
    controller.handleKeyDown(
      makeKeyEvent("keydown", {
        code: "ShiftLeft",
        key: "Shift",
        timeStamp: 100.0,
      }),
    );
    controller.handleKeyDown(
      makeKeyEvent("keydown", { code: "KeyT", key: "T", timeStamp: 120.0 }),
    );
    controller.handleKeyDown(
      makeKeyEvent("keydown", { code: "KeyE", key: "e", timeStamp: 160.0 }),
    );
    const discardedId = controller.finishRun(
      makeMeta({
        aborted: true,
        abortEvent: makeKeyEvent("keydown", {
          code: "Tab",
          key: "Tab",
          timeStamp: 200.0,
        }),
      }),
    );
    expect(discardedId).toBeNull();
    expect(sealed).toHaveLength(0);

    // 3 non-modifier keys ("teh" + Tab) with last key releasing during post-abort grace window
    controller.handleKeyDown(
      makeKeyEvent("keydown", { code: "KeyT", key: "t", timeStamp: 500.0 }),
    );
    controller.handleKeyUp(
      makeKeyEvent("keyup", { code: "KeyT", key: "t", timeStamp: 550.0 }),
    );
    controller.handleKeyDown(
      makeKeyEvent("keydown", { code: "KeyE", key: "e", timeStamp: 540.0 }),
    );
    controller.handleKeyUp(
      makeKeyEvent("keyup", { code: "KeyE", key: "e", timeStamp: 590.0 }),
    );
    controller.handleKeyDown(
      makeKeyEvent("keydown", { code: "KeyH", key: "h", timeStamp: 580.0 }),
    );
    const tabEvent = makeKeyEvent("keydown", {
      code: "Tab",
      key: "Tab",
      timeStamp: 640.5,
    });
    // Even if Tab hits handleKeyDown first, non-tab-word Tab is ignored
    controller.handleKeyDown(tabEvent, { wordsHaveTab: false });
    const abortedId = controller.finishRun(
      makeMeta({
        aborted: true,
        abortEvent: tabEvent,
        target: "the end now later",
      }),
    );

    expect(abortedId).not.toBeNull();
    expect(controller.getPendingGraceCount()).toBe(1);

    // KeyH releases 45ms after Tab abort
    controller.handleKeyUp(
      makeKeyEvent("keyup", { code: "KeyH", key: "h", timeStamp: 685.5 }),
    );
    await controller.flushPendingSaves();

    expect(sealed).toHaveLength(1);
    const log = sealed[0];
    expect(log).toBeDefined();
    if (log === undefined) return;
    expect(validateRawLogV1_1(log).ok).toBe(true);
    expect(log.aborted).toBe(true);
    expect(log.abortedAt).toBe(140.5);
    expect(log.resultId).toBeUndefined();
    expect(log.events).toHaveLength(3);
    expect(log.events[2]?.d).toBe(105.5);
  });

  it("enforces target lookahead >= 2 words on timed/aborted runs and full target on fixed completed tests", () => {
    const words = makeWords(
      ["the", "quick", "brown", "fox", "jumps", "over", "lazy", "dog"],
      true,
    );

    // Completed fixed-word test -> full target text
    expect(buildTargetText(words, 7, { isFixedComplete: true })).toBe(
      "the quick brown fox jumps over lazy dog",
    );

    // Timed / aborted run at activeWordIndex 1 ("quick") -> includes at least 2 lookahead words ("brown", "fox", ...)
    const partialDefault = buildTargetText(words, 1, {
      isFixedComplete: false,
    });
    expect(partialDefault.split(" ").length).toBeGreaterThanOrEqual(4);
    expect(partialDefault).toBe("the quick brown fox jumps");

    // Explicit lookaheadWords = 1 is clamped to minimum 2 lookahead words
    const partialClamped = buildTargetText(words, 1, {
      isFixedComplete: false,
      lookaheadWords: 1,
    });
    expect(partialClamped).toBe("the quick brown fox");
  });

  it("tags captured logs with the matching configured goal", async () => {
    const goal = createGoal({
      label: "60s English — 250 WPM Sustained",
      mode: "time",
      mode2: 60,
      language: "english",
      targetWpm: 250,
      kind: "sustained",
    });

    const storage = createAnalysisStorage(new MemoryAnalysisDriver());
    const sealed: RawLogV1_1[] = [];
    const controller = new KeystrokeCaptureController({
      storage,
      onLogSealed: (log) => sealed.push(log),
    });

    controller.handleKeyDown(
      makeKeyEvent("keydown", { code: "KeyT", key: "t", timeStamp: 10 }),
    );
    controller.handleKeyUp(
      makeKeyEvent("keyup", { code: "KeyT", key: "t", timeStamp: 50 }),
    );

    controller.finishRun(
      makeMeta({
        testContext: {
          mode: "time",
          mode2: 60,
          language: "english",
          punctuation: false,
          numbers: false,
          layout: "default",
        },
        target: "the end now",
      }),
    );
    await controller.flushPendingSaves();

    expect(sealed).toHaveLength(1);
    expect(sealed[0]?.goal.id).toBe(goal.id);
    expect(sealed[0]?.goal.targetWpm).toBe(250);
    expect(sealed[0]?.goal.kind).toBe("sustained");
  });

  it("detects host platform accurately", () => {
    expect(detectPlatform({ platform: "MacIntel" })).toBe("mac");
    expect(detectPlatform({ userAgentData: { platform: "Windows" } })).toBe(
      "win",
    );
    expect(detectPlatform({ platform: "Linux x86_64" })).toBe("linux");
    expect(detectPlatform({ platform: "FreeBSD" })).toBe("other");
  });

  it("marks sealed logs awaiting-consent while signed out and pending while signed in (completed + aborted)", async () => {
    const storage = createAnalysisStorage(new MemoryAnalysisDriver());
    let signedIn = false;
    const savedLogs: RawLogV1_1[] = [];
    const controller = new KeystrokeCaptureController({
      storage,
      isSignedIn: () => signedIn,
      onLogSaved: (log) => savedLogs.push(log),
    });

    // Signed out completed run -> awaiting-consent
    controller.handleKeyDown(
      makeKeyEvent("keydown", { code: "KeyA", key: "a", timeStamp: 10 }),
    );
    controller.handleKeyUp(
      makeKeyEvent("keyup", { code: "KeyA", key: "a", timeStamp: 50 }),
    );
    controller.finishRun(makeMeta({ aborted: false }));
    await controller.flushPendingSaves();

    // Signed in completed + aborted runs -> pending
    signedIn = true;
    controller.handleKeyDown(
      makeKeyEvent("keydown", { code: "KeyB", key: "b", timeStamp: 100 }),
    );
    controller.handleKeyUp(
      makeKeyEvent("keyup", { code: "KeyB", key: "b", timeStamp: 140 }),
    );
    controller.finishRun(makeMeta({ aborted: false }));

    for (const [idx, ch] of ["t", "e", "h"].entries()) {
      controller.handleKeyDown(
        makeKeyEvent("keydown", {
          code: `Key${ch.toUpperCase()}`,
          key: ch,
          timeStamp: 200 + idx * 40,
        }),
      );
      controller.handleKeyUp(
        makeKeyEvent("keyup", {
          code: `Key${ch.toUpperCase()}`,
          key: ch,
          timeStamp: 230 + idx * 40,
        }),
      );
    }
    controller.finishRun(makeMeta({ aborted: true }));
    await controller.flushPendingSaves();

    expect(savedLogs).toHaveLength(3);
    expect(await storage.getSyncCounts()).toEqual({
      pending: 2,
      synced: 0,
      localOnly: 0,
      awaitingConsent: 1,
    });
  });
});
