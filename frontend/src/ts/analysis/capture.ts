import {
  validateRawLogV1_1,
  type GoalSpec,
  type KeyEventV1_1,
  type LogSettingsV1_1,
  type Platform,
  type RawLogV1_1,
} from "@monkeytype/analysis";
import { envConfig } from "virtual:env-config";
import { isAuthenticated } from "../auth/state";
import { resolveGoalForCapture, type CaptureTestContext } from "./goals";
import {
  analysisStorage,
  type AnalysisStorage,
  type LogSyncState,
} from "./storage";
import { generateUlid } from "./ulid";

export const FINISH_GRACE_WINDOW_MS = 250;
export const ABORT_GRACE_WINDOW_MS = 200;
export const MIN_ABORT_NON_MODIFIER_KEYS = 3;
export const DEFAULT_LOOKAHEAD_WORDS = 3;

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

const IGNORED_NAVIGATION_KEYS: ReadonlySet<string> = new Set([
  "Escape",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

export type TargetWordLike = {
  text: string;
  textWithCommit: string;
  commit: string;
};

export type CaptureSettingsInput = {
  stopOnError: string | boolean;
  blindMode: boolean;
  lazyMode: boolean;
  layout: string;
  source?: LogSettingsV1_1["source"];
};

export type CaptureRunMeta = {
  testContext: CaptureTestContext;
  settings: CaptureSettingsInput;
  target: string;
  aborted: boolean;
  abortEvent?: KeyboardEvent;
};

type OpenKeyEntry = {
  event: KeyEventV1_1;
  downTs: number;
};

type PreStartModifier = {
  code: string;
  key: string;
  downTs: number;
};

type ActiveRunBuffer = {
  logId: string;
  startedAt: number;
  firstKeyDownTs: number;
  lastT: number;
  previewMs: number;
  nonModifierCount: number;
  events: KeyEventV1_1[];
  openKeys: Map<string, OpenKeyEntry>;
};

type SealingSession = {
  logId: string;
  resultId?: string;
  aborted: boolean;
  abortedAt?: number;
  startedAt: number;
  previewMs: number;
  platform: Platform;
  settings: LogSettingsV1_1;
  goal: GoalSpec;
  target: string;
  events: KeyEventV1_1[];
  openKeys: Map<string, OpenKeyEntry>;
  timer: ReturnType<typeof setTimeout> | null;
  sealed: boolean;
};

export type CaptureControllerOptions = {
  storage?: AnalysisStorage;
  appVersion?: string;
  platform?: Platform;
  finishGraceMs?: number;
  abortGraceMs?: number;
  nowEpochMs?: () => number;
  getTimelineNow?: () => number | null;
  scheduleRaf?: (cb: (ts: number) => void) => number;
  cancelRaf?: (id: number) => void;
  isSignedIn?: () => boolean;
  onLogSealed?: (log: RawLogV1_1) => void;
  onLogSaved?: (log: RawLogV1_1) => void;
};

function round1(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? 0 : rounded;
}

export function isModifierKeyboardEvent(
  event: Pick<KeyboardEvent, "key" | "code">,
): boolean {
  return MODIFIER_KEYS.has(event.key) || MODIFIER_CODES.has(event.code);
}

export function isBackspaceKeyboardEvent(
  event: Pick<KeyboardEvent, "key" | "code">,
): boolean {
  return event.key === "Backspace" || event.code === "Backspace";
}

/** Detects host platform for deterministic word-delete alignment. */
export function detectPlatform(nav?: {
  platform?: string;
  userAgent?: string;
  userAgentData?: { platform?: string };
}): Platform {
  const browserNav:
    | {
        platform?: string;
        userAgent?: string;
        userAgentData?: { platform?: string };
      }
    | undefined = typeof navigator !== "undefined" ? navigator : undefined;
  const sourceNav = nav ?? browserNav;

  if (sourceNav === undefined) return "other";

  const raw = (
    sourceNav.userAgentData?.platform ??
    sourceNav.platform ??
    sourceNav.userAgent ??
    ""
  ).toLowerCase();

  if (
    raw.includes("mac") ||
    raw.includes("iphone") ||
    raw.includes("ipad") ||
    raw.includes("ipod")
  ) {
    return "mac";
  }
  if (raw.includes("win")) return "win";
  if (raw.includes("linux") || raw.includes("x11")) return "linux";
  return "other";
}

/**
 * Builds the exact `log.target` string honoring the v1.1 lookahead rule:
 * - Completed fixed-word tests: full target text.
 * - Timed and aborted runs: at least 2 lookahead words past the last attempted word.
 */
export function buildTargetText(
  words: readonly TargetWordLike[],
  activeWordIndex: number,
  options: {
    isFixedComplete: boolean;
    lookaheadWords?: number;
  },
): string {
  if (words.length === 0) return "";

  const sliceEnd = options.isFixedComplete
    ? words.length
    : Math.min(
        words.length,
        Math.max(0, activeWordIndex) +
          1 +
          Math.max(2, options.lookaheadWords ?? DEFAULT_LOOKAHEAD_WORDS),
      );

  const selected = words.slice(0, sliceEnd);
  if (selected.length === 0) return "";

  let out = "";
  for (let i = 0; i < selected.length; i++) {
    const word = selected[i];
    if (word === undefined) continue;
    if (i === selected.length - 1) {
      // Strip a trailing space commit on the final word (preserve trailing newline if any).
      out += word.commit === " " ? word.text : word.textWithCommit;
    } else {
      out += word.textWithCommit;
    }
  }
  return out;
}

function defaultGetTimelineNow(): number | null {
  if (typeof document === "undefined") return null;
  const currentTime = document.timeline?.currentTime;
  if (typeof currentTime === "number" && Number.isFinite(currentTime)) {
    return currentTime;
  }
  return null;
}

function normalizeEventCode(
  event: Pick<KeyboardEvent, "code" | "key">,
): string {
  if (event.code.length > 0) return event.code;
  if (event.key.length > 0) return event.key;
  return "Unidentified";
}

function normalizeEventKey(event: Pick<KeyboardEvent, "code" | "key">): string {
  if (event.key.length > 0) return event.key;
  if (event.code.length > 0) return event.code;
  return "Unidentified";
}

function computePreviewMs(
  firstKeyDownTs: number,
  wordsRenderedTs: number | null,
): number {
  if (wordsRenderedTs === null || !Number.isFinite(wordsRenderedTs)) {
    return 0;
  }
  const diff = firstKeyDownTs - wordsRenderedTs;
  // Guard against mismatched clock origins (e.g. synthetic test events using epoch ms)
  // or negative diffs when a key arrives in the same frame as render.
  if (!Number.isFinite(diff) || diff <= 0 || diff > 86_400_000) {
    return 0;
  }
  return round1(diff);
}

/**
 * Dedicated raw keystroke v1.1 capture state machine.
 *
 * Hot-path `handleKeyDown` / `handleKeyUp` only mutate plain in-memory objects
 * (zero IndexedDB I/O, zero align() calls, zero DOM layout reads).
 */
export class KeystrokeCaptureController {
  private readonly storage: AnalysisStorage;
  private readonly appVersion: string;
  private readonly platform: Platform;
  private readonly finishGraceMs: number;
  private readonly abortGraceMs: number;
  private readonly nowEpochMs: () => number;
  private readonly getTimelineNow: () => number | null;
  private readonly scheduleRaf: ((cb: (ts: number) => void) => number) | null;
  private readonly cancelRaf: ((id: number) => void) | null;
  private isSignedIn: () => boolean;
  private readonly onLogSealed?: (log: RawLogV1_1) => void;
  private onLogSaved?: (log: RawLogV1_1) => void;

  private activeRun: ActiveRunBuffer | null = null;
  private preStartModifiers = new Map<string, PreStartModifier>();
  private wordsRenderedTs: number | null = null;
  private pendingRenderRafId: number | null = null;
  private eventRefMap = new WeakMap<KeyboardEvent, KeyEventV1_1>();
  private lastAbortEvent: KeyboardEvent | undefined = undefined;
  private sealingSessions = new Map<string, SealingSession>();
  private pendingSaves = new Set<Promise<void>>();

  constructor(options: CaptureControllerOptions = {}) {
    this.storage = options.storage ?? analysisStorage;
    this.appVersion =
      options.appVersion ?? (envConfig.clientVersion || "0.0.0");
    this.platform = options.platform ?? detectPlatform();
    this.finishGraceMs = options.finishGraceMs ?? FINISH_GRACE_WINDOW_MS;
    this.abortGraceMs = options.abortGraceMs ?? ABORT_GRACE_WINDOW_MS;
    this.nowEpochMs = options.nowEpochMs ?? (() => Date.now());
    this.getTimelineNow = options.getTimelineNow ?? defaultGetTimelineNow;
    this.scheduleRaf =
      options.scheduleRaf ??
      (typeof requestAnimationFrame === "function"
        ? (cb) => requestAnimationFrame(cb)
        : null);
    this.cancelRaf =
      options.cancelRaf ??
      (typeof cancelAnimationFrame === "function"
        ? (id) => cancelAnimationFrame(id)
        : null);
    this.isSignedIn = options.isSignedIn ?? (() => false);
    this.onLogSealed = options.onLogSealed;
    this.onLogSaved = options.onLogSaved;
  }

  /** Registers a callback invoked after a sealed log is saved to local storage. */
  setOnLogSaved(listener: ((log: RawLogV1_1) => void) | undefined): void {
    this.onLogSaved = listener;
  }

  /** Records when fresh test words became visible for `previewMs`. */
  markWordsRendered(renderedTimestamp?: number): void {
    if (this.pendingRenderRafId !== null && this.cancelRaf !== null) {
      this.cancelRaf(this.pendingRenderRafId);
      this.pendingRenderRafId = null;
    }

    if (renderedTimestamp !== undefined && Number.isFinite(renderedTimestamp)) {
      this.wordsRenderedTs = renderedTimestamp;
      return;
    }

    const immediate = this.getTimelineNow();
    if (immediate !== null) {
      this.wordsRenderedTs = immediate;
    } else {
      this.wordsRenderedTs = null;
    }

    if (this.scheduleRaf !== null) {
      this.pendingRenderRafId = this.scheduleRaf((rafTs) => {
        this.pendingRenderRafId = null;
        // Only update if the user hasn't already started typing.
        if (this.activeRun === null && Number.isFinite(rafTs)) {
          this.wordsRenderedTs = rafTs;
        }
      });
    }
  }

  /** Clears the active unsealed buffer (never touches sealing grace-window sessions). */
  resetActiveRun(): void {
    this.activeRun = null;
    this.preStartModifiers.clear();
    this.lastAbortEvent = undefined;
  }

  /** Notes the KeyboardEvent that triggered a quick-restart abort so `abortedAt` uses its `event.timeStamp`. */
  noteAbortEvent(event: KeyboardEvent): void {
    this.lastAbortEvent = event;
  }

  /** Hot-path `keydown` handler. Strictly O(1), zero I/O, zero `performance.now()`. */
  handleKeyDown(
    event: KeyboardEvent,
    options?: {
      canRecord?: boolean;
      wordsHaveTab?: boolean;
    },
  ): void {
    if (options?.canRecord === false) return;

    const ts = event.timeStamp;
    if (!Number.isFinite(ts)) return;

    const isBackspace = isBackspaceKeyboardEvent(event);
    const isModifier = isModifierKeyboardEvent(event);

    // Drop auto-repeat for regular and modifier keys; NEVER drop for Backspace.
    if (event.repeat && !isBackspace) {
      return;
    }

    // Ignore navigation / Escape / non-typing Tab keys.
    if (IGNORED_NAVIGATION_KEYS.has(event.key)) {
      return;
    }
    if (event.key === "Tab" && options?.wordsHaveTab !== true) {
      return;
    }
    if (/^F\d{1,2}$/.test(event.key)) {
      return;
    }

    const code = normalizeEventCode(event);
    const key = normalizeEventKey(event);

    // Before the first non-modifier key, track held modifiers so e.g. Shift+T
    // at char 0 captures Shift without starting a run on bare Alt+Tab / Cmd+R.
    if (this.activeRun === null) {
      if (isModifier) {
        if (!event.repeat) {
          this.preStartModifiers.set(code, { code, key, downTs: ts });
        }
        return;
      }

      // Start a new run buffer on first non-modifier keydown.
      const promoted = Array.from(this.preStartModifiers.values()).sort(
        (a, b) => a.downTs - b.downTs,
      );
      this.preStartModifiers.clear();

      const earliestPromoted = promoted[0];
      const firstKeyDownTs =
        earliestPromoted !== undefined
          ? Math.min(earliestPromoted.downTs, ts)
          : ts;
      const run: ActiveRunBuffer = {
        logId: generateUlid(this.nowEpochMs()),
        startedAt: this.nowEpochMs(),
        firstKeyDownTs,
        lastT: 0,
        previewMs: computePreviewMs(firstKeyDownTs, this.wordsRenderedTs),
        nonModifierCount: 0,
        events: [],
        openKeys: new Map(),
      };

      for (const mod of promoted) {
        const modT = Math.max(
          run.lastT,
          round1(Math.max(0, mod.downTs - firstKeyDownTs)),
        );
        run.lastT = modT;
        const modEv: KeyEventV1_1 = {
          t: modT,
          d: null,
          code: mod.code,
          key: mod.key,
        };
        run.events.push(modEv);
        run.openKeys.set(mod.code, { event: modEv, downTs: mod.downTs });
      }

      this.activeRun = run;
    }

    const run = this.activeRun;
    const rawT = round1(Math.max(0, ts - run.firstKeyDownTs));
    const t = rawT < run.lastT ? run.lastT : rawT;
    run.lastT = t;

    const recorded: KeyEventV1_1 =
      event.repeat && isBackspace
        ? { t, d: null, code, key, repeat: true }
        : { t, d: null, code, key };

    run.events.push(recorded);
    this.eventRefMap.set(event, recorded);

    if (!isModifier) {
      run.nonModifierCount += 1;
    }

    // For repeated Backspace, keep the original physical press open so its hold
    // duration `d` reflects the true physical release; repeats keep `d: null`.
    if (!(event.repeat && isBackspace)) {
      run.openKeys.set(code, { event: recorded, downTs: ts });
    }
  }

  /**
   * Patches the produced character after Monkeytype's layout emulator resolves
   * `getCharFromEvent(event)`, preserving exact synchronous `keydown` order.
   */
  patchEmulatedKey(event: KeyboardEvent, emulatedChar: string): void {
    if (emulatedChar.length === 0) return;
    const recorded = this.eventRefMap.get(event);
    if (recorded !== undefined) {
      recorded.key = emulatedChar;
    }
  }

  /**
   * Hot-path `keyup` handler (bound on `window` so trailing releases during
   * post-finish / post-abort grace windows are captured even after input blur).
   */
  handleKeyUp(event: KeyboardEvent): void {
    const ts = event.timeStamp;
    if (!Number.isFinite(ts)) return;
    const code = normalizeEventCode(event);

    // 1. Resolve open pre-start modifier if still idle.
    if (this.preStartModifiers.has(code)) {
      this.preStartModifiers.delete(code);
    }

    // 2. Resolve open key in any pending sealing grace-window session first.
    for (const session of this.sealingSessions.values()) {
      const open = session.openKeys.get(code);
      if (open !== undefined && ts >= open.downTs) {
        open.event.d = round1(Math.max(0, ts - open.downTs));
        session.openKeys.delete(code);
        if (session.openKeys.size === 0) {
          this.sealSession(session);
        }
      }
    }

    // 3. Resolve open key in the active run buffer.
    const run = this.activeRun;
    if (run !== null) {
      const open = run.openKeys.get(code);
      if (open !== undefined && ts >= open.downTs) {
        open.event.d = round1(Math.max(0, ts - open.downTs));
        run.openKeys.delete(code);
      }
    }
  }

  /**
   * Handles window blur: never fabricates keyups. Leaves still-held keys with
   * `d: null` and immediately seals any waiting grace-window sessions.
   */
  handleWindowBlur(): void {
    this.preStartModifiers.clear();
    if (this.activeRun !== null) {
      this.activeRun.openKeys.clear();
    }
    for (const session of Array.from(this.sealingSessions.values())) {
      session.openKeys.clear();
      this.sealSession(session);
    }
  }

  /**
   * Detaches the active run into the background grace window and returns its
   * ULID `logId` immediately (zero delay to results screen).
   */
  finishRun(meta: CaptureRunMeta): string | null {
    const run = this.activeRun;
    const abortEvent =
      meta.abortEvent ?? (meta.aborted ? this.lastAbortEvent : undefined);
    this.activeRun = null;
    this.preStartModifiers.clear();
    this.lastAbortEvent = undefined;

    if (run === null || run.events.length === 0) {
      return null;
    }

    // If an abort hotkey KeyboardEvent (e.g. Enter quick-restart) was just
    // recorded as the final event, strip it so it becomes `abortedAt` only.
    if (meta.aborted && abortEvent !== undefined) {
      const abortRecorded = this.eventRefMap.get(abortEvent);
      if (
        abortRecorded !== undefined &&
        run.events[run.events.length - 1] === abortRecorded
      ) {
        run.events.pop();
        if (!isModifierKeyboardEvent(abortEvent)) {
          run.nonModifierCount = Math.max(0, run.nonModifierCount - 1);
        }
        const abortCode = normalizeEventCode(abortEvent);
        if (run.openKeys.get(abortCode)?.event === abortRecorded) {
          run.openKeys.delete(abortCode);
        }
      }
    }

    // Enforce >= 3 non-modifier key floor for aborted runs.
    if (meta.aborted && run.nonModifierCount < MIN_ABORT_NON_MODIFIER_KEYS) {
      return null;
    }

    if (run.events.length === 0) {
      return null;
    }

    // Skip zen mode (no target words to align against).
    if (meta.testContext.mode === "zen" && meta.target.length === 0) {
      return null;
    }

    const goal = resolveGoalForCapture(meta.testContext);
    const settings: LogSettingsV1_1 = {
      stopOnError: meta.settings.stopOnError,
      blindMode: meta.settings.blindMode,
      lazyMode: meta.settings.lazyMode,
      emulatedLayout:
        meta.settings.layout !== "" && meta.settings.layout !== "default"
          ? meta.settings.layout
          : null,
      source: meta.settings.source ?? "free",
    };

    let abortedAt: number | undefined;
    if (
      meta.aborted &&
      abortEvent !== undefined &&
      Number.isFinite(abortEvent.timeStamp)
    ) {
      const rel = round1(
        Math.max(0, abortEvent.timeStamp - run.firstKeyDownTs),
      );
      abortedAt = Math.max(run.lastT, rel);
    }

    const session: SealingSession = {
      logId: run.logId,
      aborted: meta.aborted,
      abortedAt,
      startedAt: run.startedAt,
      previewMs: run.previewMs,
      platform: this.platform,
      settings,
      goal,
      target: meta.target,
      events: run.events,
      openKeys: run.openKeys,
      timer: null,
      sealed: false,
    };

    this.sealingSessions.set(session.logId, session);

    if (session.openKeys.size === 0) {
      this.sealSession(session);
    } else {
      const graceMs = meta.aborted ? this.abortGraceMs : this.finishGraceMs;
      session.timer = setTimeout(() => {
        this.sealSession(session);
      }, graceMs);
    }

    return session.logId;
  }

  /**
   * Attaches a backend `resultId` either before sealing (still in grace window)
   * or after sealing (updates the persisted IndexedDB record).
   */
  async attachResultId(logId: string, resultId: string): Promise<boolean> {
    if (logId === "" || resultId === "") return false;
    const pending = this.sealingSessions.get(logId);
    if (pending !== undefined && !pending.sealed) {
      pending.resultId = resultId;
      return true;
    }
    return this.storage.attachResultId(logId, resultId);
  }

  /** Waits for all in-flight persistence writes (useful for tests). */
  async flushPendingSaves(): Promise<void> {
    await Promise.all(Array.from(this.pendingSaves));
  }

  /** Returns number of sessions currently waiting in post-finish/abort grace windows. */
  getPendingGraceCount(): number {
    return this.sealingSessions.size;
  }

  private sealSession(session: SealingSession): void {
    if (session.sealed) return;
    session.sealed = true;

    if (session.timer !== null) {
      clearTimeout(session.timer);
      session.timer = null;
    }
    this.sealingSessions.delete(session.logId);

    const log: RawLogV1_1 = {
      v: "1.1",
      logId: session.logId,
      aborted: session.aborted,
      startedAt: session.startedAt,
      appVersion: this.appVersion,
      clock: "event.timeStamp",
      previewMs: session.previewMs,
      platform: session.platform,
      settings: session.settings,
      goal: session.goal,
      target: session.target,
      events: session.events,
    };

    if (session.resultId !== undefined) {
      log.resultId = session.resultId;
    }
    if (session.abortedAt !== undefined) {
      log.abortedAt = session.abortedAt;
    }

    const validated = validateRawLogV1_1(log);
    if (!validated.ok) {
      console.error(
        "Sealed RawLogV1_1 failed schema validation",
        validated.issues,
      );
      return;
    }

    this.onLogSealed?.(validated.value);

    const syncState: LogSyncState = this.isSignedIn()
      ? "pending"
      : "awaiting-consent";

    const savePromise = this.storage
      .saveLog(validated.value, { syncState })
      .then((saved) => {
        if (saved) {
          this.onLogSaved?.(validated.value);
        }
        return undefined;
      })
      .catch((err: unknown) => {
        console.error("Failed to save RawLogV1_1 to local storage", err);
      });

    this.pendingSaves.add(savePromise);
    void savePromise.finally(() => {
      this.pendingSaves.delete(savePromise);
    });
  }
}

export const keystrokeCapture = new KeystrokeCaptureController({
  isSignedIn: isAuthenticated,
});

let windowListenersInstalled = false;

/** Installs passive window `keyup` and `blur` listeners once for grace-window capture. */
export function ensureCaptureWindowListeners(): void {
  if (windowListenersInstalled || typeof window === "undefined") return;
  windowListenersInstalled = true;
  window.addEventListener(
    "keyup",
    (e) => {
      keystrokeCapture.handleKeyUp(e);
    },
    { capture: true, passive: true },
  );
  window.addEventListener("blur", () => {
    keystrokeCapture.handleWindowBlur();
  });
}
