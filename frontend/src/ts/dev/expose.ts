// Dev-only `window.__mt` handle for poking app internals from the browser console
// or browser automation. Loaded via dynamic import behind `import.meta.env.DEV`.
import type { Command } from "../commandline/types";
import { getConfig } from "../config/store";
import { setConfig } from "../config/setters";
import { getInputElement } from "../input/input-element";
import { setPreloading } from "../router/create-router";
import { getRouter } from "../router/instance";
import { navigate } from "../router/navigate";
import type { EventLog } from "@monkeytype/schemas/event-log";
import {
  parseEventLogInput,
  showEventLogInViewer,
} from "../states/event-log-viewer";
import { getRoutePage } from "../states/router";
import { hideModal, showModal } from "../states/modals";
import * as CustomText from "../test/engine/custom-text";
import { getCurrentInput } from "../test/engine/events/data";
import { restartTest } from "../test/test-logic";
import { quickLogin, signOut, whenUserDataLoaded } from "./auth";
import { trackedSignals } from "./signal-tracker";
import { tribeHandle } from "./tribe";
import { compose, typeText } from "./typing-driver";

// app code reads letters through the Words instance's registry, which dev
// tools can't reach: query the DOM instead (spec Q33 exempts dev/)
const LETTER_SELECTOR = '[data-ui-element="letter"]';

// Modules hot-updated since the page loaded. Kept on window: it survives this
// module's own hot update, and the listener registers once per page.
if (window.__mtHotUpdates === undefined) {
  window.__mtHotUpdates = [];
  import.meta.hot?.on("vite:afterUpdate", (payload) => {
    // css updates leave no stale state
    for (const update of payload.updates) {
      if (update.type === "js-update") window.__mtHotUpdates?.push(update.path);
    }
  });
}

type LetterSnapshot = { text: string; icon?: string; classes: string };
type ChildSnapshot =
  | { index: number; classes: string; letters: LetterSnapshot[] }
  | { sibling: string };

/** The rendered #words children: words with their letters, plus newline siblings. */
function wordsSnapshot(): ChildSnapshot[] {
  const words = document.querySelector("#words");
  if (words === null) return [];
  return [...words.children].map((child): ChildSnapshot => {
    if (!child.classList.contains("word")) return { sibling: child.className };
    return {
      index: Number((child as HTMLElement).dataset["wordindex"]),
      classes: child.className,
      letters: [...child.querySelectorAll(`:scope > ${LETTER_SELECTOR}`)].map(
        (letter) => ({
          text: letter.textContent ?? "",
          icon: letter.querySelector("i")?.className,
          classes: letter.className,
        }),
      ),
    };
  });
}

/**
 * Px offset of the caret from where it should be: the start edge of the next
 * letter to type, or the end edge of the last letter (left/right, mirrored for
 * right to left words). Within a few px is on.
 */
function caretOffset(): { dx: number; dy: number } | undefined {
  const caret = document.querySelector('[data-ui-element="caret"]');
  const letters = document.querySelectorAll(
    `#words .word.active ${LETTER_SELECTOR}`,
  );
  if (caret === null || letters.length === 0) return undefined;
  const index = getCurrentInput().length;
  const target = (letters[index] ?? letters[letters.length - 1]) as Element;
  const targetRect = target.getBoundingClientRect();
  const caretRect = caret.getBoundingClientRect();
  const isRtl = getComputedStyle(target).direction === "rtl";
  const atStart = letters[index] !== undefined;
  const targetX = atStart !== isRtl ? targetRect.left : targetRect.right;
  return {
    dx: Math.round(caretRect.left - targetX),
    dy: Math.round(caretRect.top - targetRect.top),
  };
}

/** Starts a custom test with `text`, as the custom text modal's simple mode. */
async function setCustomText(text: string): Promise<void> {
  const words = text
    .replace(/ +/g, " ")
    .replace(/( *(\r\n|\r|\n) *)/g, "\n ")
    .split(" ")
    .filter((word) => word !== "");
  CustomText.setMode("repeat");
  CustomText.setPipeDelimiter(false);
  CustomText.setText(words);
  CustomText.setLimitMode("word");
  CustomText.setLimitValue(words.length);
  setConfig("mode", "custom");
  await restartTest();
}

/**
 * Layout problems on the test page, empty when it's laid out right: the active
 * word inside the words wrapper, the caret and the words input on it, three
 * full lines (unless all lines are shown), the tape anchor at the tape margin.
 */
function checkLayout(): string[] {
  const wrapper = document.querySelector("#wordsWrapper");
  const words = document.querySelector<HTMLElement>("#words");
  const active = words?.querySelector<HTMLElement>(".word.active") ?? null;
  if (wrapper === null || words === null || active === null) {
    return ["no active word"];
  }
  const issues: string[] = [];
  const wr = wrapper.getBoundingClientRect();
  const ar = active.getBoundingClientRect();
  const px = Math.round;

  if (ar.top < wr.top - 1 || ar.bottom > wr.bottom + 1) {
    issues.push(
      `active word ${px(ar.top)}-${px(ar.bottom)} outside wrapper ${px(wr.top)}-${px(wr.bottom)}`,
    );
  }
  const caret = caretOffset();
  // a few px off is on, more at big font sizes
  const caretTolerance = Math.max(4, ar.height * 0.1);
  if (
    caret !== undefined &&
    (Math.abs(caret.dx) > caretTolerance || Math.abs(caret.dy) > caretTolerance)
  ) {
    issues.push(`caret off by ${caret.dx},${caret.dy}`);
  }
  const input = getInputElement().getBoundingClientRect();
  if (
    Math.abs(input.top + input.height / 2 - (ar.top + ar.height / 2)) >
    ar.height
  ) {
    issues.push(`words input off the active word by ${px(input.top - ar.top)}`);
  }

  if (getConfig.tapeMode !== "off") {
    const margin = wr.left + (wr.width * getConfig.tapeMargin) / 100;
    const letters = active.querySelectorAll(LETTER_SELECTOR);
    const anchor =
      getConfig.tapeMode === "letter"
        ? letters[getCurrentInput().length]?.getBoundingClientRect().left
        : ar.left;
    if (anchor !== undefined && Math.abs(anchor - margin) > 3) {
      issues.push(`tape anchor ${px(anchor - margin)} from the tape margin`);
    }
  } else if (
    getConfig.mode !== "zen" &&
    (!getConfig.showAllLines || getConfig.mode === "time")
  ) {
    const wordEls = [...words.querySelectorAll<HTMLElement>(".word")];
    const tops = [
      ...new Set(wordEls.map((el) => px(el.getBoundingClientRect().top))),
    ].sort((a, b) => a - b);
    const lineHeight = (tops[1] ?? 0) - (tops[0] ?? 0);
    if (tops.length > 1 && Math.abs(wr.height - 3 * lineHeight) > 3) {
      issues.push(`wrapper ${px(wr.height)}px, not 3 lines of ${lineHeight}px`);
    }
    const clipped = wordEls.find((el) => {
      const r = el.getBoundingClientRect();
      return (
        r.top >= wr.top - 1 && r.top < wr.bottom - 2 && r.bottom > wr.bottom + 1
      );
    });
    if (clipped !== undefined) {
      issues.push(`word ${clipped.dataset["wordindex"]} cut off at the bottom`);
    }
  }

  const marginTop = words.style.marginTop;
  if (marginTop !== "" && marginTop !== "0px") {
    issues.push(`#words margin-top ${marginTop} (line jump unfinished)`);
  }
  return issues;
}

function findCommand(id: string, list: Command[]): Command | undefined {
  for (const command of list) {
    if (command.id === id) return command;
    // dynamic lists (presets, tags, custom themes) fill in on open
    command.subgroup?.beforeList?.();
    const found =
      command.subgroup !== undefined
        ? findCommand(id, command.subgroup.list)
        : undefined;
    if (found !== undefined) return found;
  }
  return undefined;
}

// every command runCommand reaches: the commandline's, plus the tribe room
// settings (only in the room config modal, not the commandline)
async function allCommands(): Promise<Command[]> {
  // lazy: the lists open indexedDB on import, expose loads in jsdom tests
  const { commands } = await import("../commandline/lists");
  const tribeMode = await import("../commandline/lists/tribe-mode");
  return [
    ...commands.list,
    ...Object.values(tribeMode).flatMap((value) =>
      typeof value === "object" && "list" in value ? value.list : [],
    ),
  ];
}

function collectIds(list: Command[], ids: string[]): void {
  for (const command of list) {
    ids.push(command.id);
    command.subgroup?.beforeList?.();
    if (command.subgroup !== undefined) collectIds(command.subgroup.list, ids);
  }
}

/** Ids `runCommand` accepts, optionally filtered by substring (case ignored). */
async function commandIds(filter = ""): Promise<string[]> {
  const ids: string[] = [];
  collectIds(await allCommands(), ids);
  const needle = filter.toLowerCase();
  return ids.filter((id) => id.toLowerCase().includes(needle));
}

/**
 * Runs a commandline command like the commandline does: opens it (the test
 * unfocuses, the out of focus warning blurs the words after 1s), executes the
 * command, closes it. Input commands take `input` as typed (no validation).
 * Ids: `change<ConfigKey>` subgroups, `set<ConfigKey><Value>`,
 * `set<ConfigKey>Custom` inputs (eg. setFontSizeCustom); list them with
 * `commandIds`. Tribe room settings (`setTribeModeHealth`) need the leader of
 * a custom room.
 */
async function runCommand(id: string, input?: string): Promise<void> {
  const command = findCommand(id, await allCommands());
  if (command?.exec === undefined) {
    throw new Error(`No executable commandline command "${id}"`);
  }
  showModal("Commandline");
  // the out of focus warning shows 1s after unfocusing
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const exec = command.exec as (options: { input?: unknown }) => void;
  exec({
    input:
      input !== undefined && "inputValueConvert" in command
        ? (command.inputValueConvert as (value: string) => unknown)(input)
        : input,
  });
  hideModal("Commandline");
}

function findSignal(name: string): (typeof trackedSignals)[number] {
  const matches = trackedSignals.filter((s) => s.name === name);
  if (matches.length === 0) {
    // memos and plain functions aren't tracked: point at what is
    const near = trackedSignals
      .map((s) => s.name)
      .filter((n) => n.toLowerCase().includes(name.slice(0, 4).toLowerCase()));
    throw new Error(
      `No tracked signal named "${name}" (memos aren't tracked; list with __mt.signals(filter)). Similar: ${near.slice(0, 10).join(", ") || "none"}`,
    );
  }
  if (matches.length > 1) {
    throw new Error(
      `${matches.length} signals named "${name}": ${matches.map((s) => s.source).join(", ")}`,
    );
  }
  return matches[0] as (typeof trackedSignals)[number];
}

/**
 * Dev-only browser handle, read by agents before scripting (docs/AGENT_BROWSER.md).
 * Read app state through these members or the DOM: importing app modules from
 * an injected script loads a separate module instance with its own state.
 */
const mt = {
  /**
   * Client-side route change: `navigate("/settings?x=1")` for a raw path, or
   * `navigate({ to, params, search })`.
   */
  navigate: async (
    options: string | Parameters<typeof navigate>[0],
  ): Promise<void> =>
    navigate(typeof options === "string" ? { href: options } : options),
  /** Page name of the last resolved route ("loading" before the first or after a failed load). */
  getRoutePage,
  /** Whether a navigation is in progress (the loading page may cover the page). */
  isNavigating: (): boolean => getRouter()?.state.status === "pending",
  /**
   * Turns intent preloading (hovered/focused links run the next page's guards
   * and loaders) off or back on, no rebuild; resets on reload. Permanent
   * switch: `INTENT_PRELOADING` in `router/create-router.ts`.
   */
  setPreloading,
  /** The config store object, not a function: `getConfig.fontSize`. */
  getConfig,
  /**
   * Writes a config key. A test setting (flagged `changeRequiresRestart`)
   * restarts the test on the test page.
   */
  setConfig,
  /** Opens a modal by `ModalId`. */
  showModal,
  /** Hides a modal by `ModalId`. */
  hideModal,
  /** Restarts the typing test. */
  restartTest,
  /**
   * Types through the real input handlers; `"\n"` is a line break, `"\b"` a
   * backspace. Second arg `msPerChar` (a number, eg. `typeText(text, 40)`)
   * paces it; else all in one task.
   */
  typeText,
  /**
   * IME composition through the real input handlers: each update is the
   * composition so far (eg. `["k", "か"]`), the last one commits.
   */
  compose,
  wordsSnapshot,
  caretOffset,
  /** Run it after any change to the test UI. */
  checkLayout,
  /**
   * `setConfig` skips the commandline's out of focus blur, so reproduce
   * commandline bugs with this. Also `applyPreset<presetId>`, and booleans as
   * `True`/`False` (`setPunctuationFalse`).
   */
  runCommand,
  commandIds,
  /** Starts a custom test with `text` (newlines become line breaks), as the custom text modal's simple mode. */
  setCustomText,
  /**
   * Opens a log in the event log viewer's preview: a compressed log
   * (`MTEVENTLOG//...`), an `EventLog` as JSON, or the object itself. The
   * viewer keeps it across hot reloads but not a full page reload, and shows
   * it once on its page: `navigate("/event-log-viewer")`.
   */
  showEventLog: async (input: string | EventLog): Promise<void> => {
    showEventLogInViewer(
      typeof input === "string" ? await parseEventLogInput(input) : input,
    );
  },
  /**
   * Signs in with the QUICK_LOGIN_* account from the frontend .env (same as
   * the DevOptions modal button); resolves once the account data is loaded,
   * rejects after 10s. Use it whenever a check needs an account: presets,
   * tags, results, sync.
   */
  quickLogin,
  /**
   * Resolves once the signed in user's account data has loaded and its config
   * is applied (at once when signed out). On a signed in page load, await it
   * before `setConfig`: the account's config replaces earlier changes.
   */
  whenUserDataLoaded,
  /**
   * Signs out the current session; resolves once the app clears it, rejects
   * after 10s. No-op without a session.
   */
  signOut,
  /**
   * Modules hot-updated since the page loaded. Not empty: the page may hold
   * stale module state, reload before measuring.
   */
  hotUpdates: (): string[] => [...(window.__mtHotUpdates ?? [])],
  /**
   * Tracked Solid signals `{ name, source, value }`, optionally filtered by
   * substring of name or source. Not every signal is tracked: list before
   * `getSignal`.
   */
  signals: (filter = "") =>
    trackedSignals
      .filter((s) => s.name.includes(filter) || s.source.includes(filter))
      .map((s) => ({ name: s.name, source: s.source, value: s.peek() })),
  /** Reads a tracked signal by exact name. */
  getSignal: (name: string) => findSignal(name).peek(),
  /** Writes a tracked signal by exact name. */
  setSignal: (name: string, value: unknown) => findSignal(name).set(value),
  /**
   * Tribe from this tab (one tab per player): `state()`, `join(roomId)`,
   * `joinMatchmaking(queue)`, `ready()`, `leave()`, `typeRace({ wpm })` and
   * `stopRace()`. Usage: the JSDoc in `dev/tribe.ts`.
   */
  tribe: tribeHandle,
};

declare global {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- interface merging
  interface Window {
    __mt: typeof mt;
    __mtHotUpdates?: string[];
  }
}

window.__mt = mt;
