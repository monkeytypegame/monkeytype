import { getInputFromDom } from "@monkeytype/event-log/helpers";
import {
  getNgramTimings,
  type NgramTiming,
} from "@monkeytype/event-log/ngrams";
import {
  binValues,
  getKeyEventIntervals,
  getReleaseBalance,
  getReleaseOffsets,
} from "@monkeytype/event-log/release-timing";
import {
  getKeypressDurations,
  getKeypressSpacing,
  getResultStats,
  getCorrectWordCharsAt,
} from "@monkeytype/event-log/stats";
import {
  computeBellness,
  computeCrossStats,
  computeDistStats,
  computePhaseLock,
  computeWordRhythm,
  probit,
  type QuantumFit,
  type Significant,
} from "@monkeytype/event-log/timing-stats";
import {
  type EventLog,
  type InputEventNoMs,
  type TestEventNoMs,
  type TestEventType,
} from "@monkeytype/schemas/event-log";
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  ScatterController,
  Tooltip,
} from "chart.js";
import chartAnnotation, {
  type AnnotationOptions,
} from "chartjs-plugin-annotation";
import {
  createDeferred,
  createEffect,
  createMemo,
  createSelector,
  createSignal,
  For,
  Index,
  JSXElement,
  on,
  onCleanup,
  Show,
  untrack,
} from "solid-js";

import type { LetterStatus } from "../test/WordLetter";

import {
  EVENT_TYPES,
  getCurrentMs,
  getDistributionOpen,
  getError,
  getEventLog,
  getEventToMark,
  getMarks,
  getNgramOpen,
  getRaw,
  getScatterOpen,
  getStage,
  getSyncEnabled,
  getTimelineZoom,
  getVideoUrl,
  getVisibleTypes,
  type Mark,
  nextMarkId,
  resetEventLogViewer,
  setCurrentMs,
  setDistributionOpen,
  setError,
  setEventLog,
  setEventToMark,
  setMarks,
  setNgramOpen,
  setRaw,
  setScatterOpen,
  setStage,
  setSyncEnabled,
  setTimelineZoom,
  setVideoFile,
  setVisibleTypes,
  parseEventLogInput,
  showEventLogInViewer,
  type SyncKind,
} from "../../../states/event-log-viewer";
import { getResultData } from "../../../test/engine/state";
import { getTheme } from "../../../theme/state";
import { cn } from "../../../utils/cn";
import { Balloon } from "../../common/Balloon";
import { Button } from "../../common/Button";
import { ChartJs } from "../../common/ChartJs";
import { type KeyFlash, Keymap } from "../../common/keymap/Keymap";
import { getKeymapLookFromConfig } from "../test/keymap-look";
import { createLetters } from "../test/letters";

// this modal is lazy loaded on its own, so it cannot rely on whatever else
// happens to have registered these. register is idempotent
Chart.register(
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  ScatterController,
  Tooltip,
  chartAnnotation,
);

const TIMELINE_TRACK_HEIGHT = 8;
const TIMELINE_TRACK_GAP = 2;
const TIMELINE_LANE_GAP = 6;
const TIMELINE_PADDING_MS = 125;
// enough to separate events a fraction of a millisecond apart - a 60s test at
// this zoom is roughly 0.06ms per pixel
const TIMELINE_MAX_ZOOM = 1000;

const TYPE_BG: Record<TestEventType, string> = {
  keydown: "bg-text",
  keyup: "bg-error",
  input: "bg-main",
  timer: "bg-sub",
  composition: "bg-sub-alt",
};

type TimelineSegment = {
  start: number;
  end: number;
  kind: "bar" | "dot";
  type: TestEventType;
  label?: string;
  topPx: number;
  bg?: string;
};

type RawSegment = Omit<TimelineSegment, "topPx">;

function buildLanes(
  events: TestEventNoMs[],
  visible: Set<TestEventType>,
): { segments: TimelineSegment[]; totalHeight: number } {
  const byType = new Map<TestEventType, RawSegment[]>();
  for (const t of EVENT_TYPES) byType.set(t, []);

  const pairKeys = visible.has("keydown") && visible.has("keyup");
  const pendingDown = new Map<string, number>();

  for (const e of events) {
    if (e.type === "keydown") {
      if (pairKeys) {
        pendingDown.set(e.data.code, e.testMs);
      } else if (visible.has("keydown")) {
        byType.get("keydown")?.push({
          start: e.testMs,
          end: e.testMs,
          kind: "dot",
          type: "keydown",
          label: e.data.code,
        });
      }
    } else if (e.type === "keyup") {
      if (pairKeys) {
        const start = pendingDown.get(e.data.code);
        if (start !== undefined) {
          byType.get("keydown")?.push({
            start,
            end: e.testMs,
            kind: "bar",
            type: "keydown",
            label: e.data.code,
          });
          pendingDown.delete(e.data.code);
        } else {
          byType.get("keyup")?.push({
            start: e.testMs,
            end: e.testMs,
            kind: "dot",
            type: "keyup",
            label: e.data.code,
          });
        }
      } else if (visible.has("keyup")) {
        byType.get("keyup")?.push({
          start: e.testMs,
          end: e.testMs,
          kind: "dot",
          type: "keyup",
          label: e.data.code,
        });
      }
    } else if (visible.has(e.type)) {
      const seg: RawSegment = {
        start: e.testMs,
        end: e.testMs,
        kind: "dot",
        type: e.type,
      };
      if (e.type === "input" && e.data.inputType.startsWith("delete")) {
        seg.bg = "bg-error";
      }
      byType.get(e.type)?.push(seg);
    }
  }

  if (pairKeys) {
    for (const [code, start] of pendingDown) {
      byType.get("keydown")?.push({
        start,
        end: start,
        kind: "dot",
        type: "keydown",
        label: code,
      });
    }
  }

  const segments: TimelineSegment[] = [];
  let y = 0;
  let firstLane = true;

  for (const t of EVENT_TYPES) {
    const segs = byType.get(t) ?? [];
    if (segs.length === 0) continue;
    if (!firstLane) y += TIMELINE_LANE_GAP;
    firstLane = false;

    const sorted = [...segs].sort((a, b) => a.start - b.start);
    let tracksUsed = 1;

    if (t === "keydown") {
      const trackEnds: number[] = [];
      for (const seg of sorted) {
        let track = trackEnds.findIndex((end) => end < seg.start);
        if (track === -1) {
          track = trackEnds.length;
          trackEnds.push(seg.end);
        } else {
          trackEnds[track] = seg.end;
        }
        segments.push({
          ...seg,
          topPx: y + track * (TIMELINE_TRACK_HEIGHT + TIMELINE_TRACK_GAP),
        });
      }
      tracksUsed = Math.max(1, trackEnds.length);
    } else {
      for (const seg of sorted) {
        segments.push({ ...seg, topPx: y });
      }
    }

    y +=
      tracksUsed * TIMELINE_TRACK_HEIGHT +
      (tracksUsed - 1) * TIMELINE_TRACK_GAP;
  }

  return { segments, totalHeight: Math.max(y, TIMELINE_TRACK_HEIGHT) };
}

const LETTER_CLASS: Record<LetterStatus, string> = {
  untyped: "text-sub",
  correct: "text-text",
  incorrect: "text-error",
  extra: "text-error-extra",
  dead: "text-sub",
  deadCorrect: "text-text",
};

/**
 * A test word as the test page would show it. Playback updates every frame:
 * the letters rebuild only when this word's input changes
 */
function SimulatedWord(props: {
  target: string;
  input: string;
  typed: boolean;
  active: boolean;
  ref: (el: HTMLDivElement) => void;
}): JSXElement {
  // target words carry their separator, and a committed word's input the
  // space that committed it. the test page shows neither
  const text = createMemo(() => props.target.replace(/ $/, ""));
  const input = createMemo(() => props.input.replace(/ $/, ""));
  const letters = createMemo(() =>
    createLetters(
      { text: text(), input: input(), composition: "" },
      { replaceTypos: false, replaceComposition: false },
    ),
  );
  return (
    <div
      ref={(el) => props.ref(el)}
      class={cn(
        "whitespace-pre",
        props.typed &&
          input() !== text() &&
          "underline decoration-error underline-offset-4",
        props.active && "underline decoration-sub underline-offset-4",
      )}
    >
      <Index each={letters()}>
        {(letter) => (
          <span class={LETTER_CLASS[letter().status]}>{letter().text}</span>
        )}
      </Index>
    </div>
  );
}

function visualizeWhitespace(s: string): string {
  return s.replace(/ /g, "␣").replace(/\t/g, "→").replace(/\n/g, "↵");
}

function inputsPerWord(events: TestEventNoMs[], wordCount: number): string[] {
  const buckets = new Map<number, InputEventNoMs[]>();
  for (const e of events) {
    if (e.type !== "input") continue;
    const bucket = buckets.get(e.data.wordIndex) ?? [];
    bucket.push(e);
    buckets.set(e.data.wordIndex, bucket);
  }
  return Array.from({ length: wordCount }, (_, i) =>
    getInputFromDom(buckets.get(i) ?? []),
  );
}

export function EventLogViewerPage(): JSXElement {
  const stage = getStage;
  const raw = getRaw;
  const ctx = getEventLog;
  const err = getError;

  const onShow = (): void => {
    parseEventLogInput(raw())
      .then((parsed) => {
        setEventLog(parsed);
        setError(null);
        setStage("preview");
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
      });
  };

  const onLoadLatest = (): void => {
    const log = getResultData()?.eventLog;
    if (log === undefined) {
      setError("No event log available - complete a test first");
      return;
    }
    showEventLogInViewer(log);
  };

  return (
    // no reset on mount: a hot reload remounts the page, and the loaded log
    // lives in the state module so it survives that. clearing is a button
    <div class="full-width flex min-w-0 flex-col gap-4 px-8">
      <div class="text-2xl text-sub">Event Log Viewer</div>
      <Show when={stage() === "input"}>
        <div class="flex flex-col gap-4">
          <textarea
            class="bg-bg-secondary h-64 w-full rounded p-2 font-mono text-xs text-text"
            placeholder='MTEVENTLOG//... or {"version": 1, "context": {...}, "events": [...]}'
            value={raw()}
            onInput={(e) => setRaw(e.currentTarget.value)}
            autocomplete="off"
          ></textarea>
          <Show when={err()}>
            <div class="text-sm text-error">{err()}</div>
          </Show>
          <div class="flex justify-end gap-2">
            <Button
              variant="button"
              onClick={onLoadLatest}
              fa={{ icon: "fa-download" }}
              text="Load latest data"
              balloon={{ text: "Load the event log from the last test" }}
            />
            <Button
              variant="button"
              onClick={resetEventLogViewer}
              fa={{ icon: "fa-trash" }}
              text="Clear"
              balloon={{
                text: "Throw away the loaded log, marks and video. State is kept across leaving the page and across hot reloads, so this is the only thing that clears it.",
              }}
            />
            <Button variant="button" onClick={onShow} text="Show" />
          </div>
        </div>
      </Show>
      <Show when={stage() === "preview" && ctx() !== null}>
        <PreviewContent
          ctx={ctx() as EventLog}
          onBack={() => setStage("input")}
        />
      </Show>
    </div>
  );
}

function PreviewContent(props: {
  ctx: EventLog;
  onBack: () => void;
}): JSXElement {
  const maxMs = untrack(() =>
    Math.ceil(
      props.ctx.events.reduce((m, e) => (e.testMs > m ? e.testMs : m), 0),
    ),
  );
  const videoUrl = getVideoUrl;
  const [videoEl, setVideoEl] = createSignal<HTMLVideoElement | undefined>(
    undefined,
  );
  const [videoDurationMs, setVideoDurationMs] = createSignal<number | null>(
    null,
  );

  const marks = getMarks;
  // eventIndex (index into props.ctx.events) → mark id
  const eventToMark = getEventToMark;

  const syncStartMark = createMemo(() =>
    marks().find((m) => m.sync === "start"),
  );
  const syncEndMark = createMemo(() => marks().find((m) => m.sync === "end"));

  const eventIndexForMark = (id: string): number | undefined => {
    const assignments = eventToMark();
    for (const [k, v] of Object.entries(assignments)) {
      if (v === id) return Number(k);
    }
    return undefined;
  };

  const syncStartEvent = createMemo(() => {
    const m = syncStartMark();
    if (m === undefined) return undefined;
    const idx = eventIndexForMark(m.id);
    if (idx === undefined) return undefined;
    return props.ctx.events[idx];
  });
  const syncEndEvent = createMemo(() => {
    const m = syncEndMark();
    if (m === undefined) return undefined;
    const idx = eventIndexForMark(m.id);
    if (idx === undefined) return undefined;
    return props.ctx.events[idx];
  });

  const isSyncable = createMemo(
    () => syncStartEvent() !== undefined && syncEndEvent() !== undefined,
  );
  const syncEnabled = getSyncEnabled;
  const isSynced = createMemo(() => isSyncable() && syncEnabled());

  createEffect(() => {
    if (!isSyncable() && syncEnabled()) setSyncEnabled(false);
  });

  const toggleSync = (): void => {
    if (!isSyncable()) return;
    setSyncEnabled(!syncEnabled());
  };

  const videoMapping = createMemo((): { startEff: number; slope: number } => {
    if (!isSynced()) return { startEff: 0, slope: 1 };
    const sM = syncStartMark() as Mark;
    const eM = syncEndMark() as Mark;
    const sE = syncStartEvent() as TestEventNoMs;
    const eE = syncEndEvent() as TestEventNoMs;
    const a = sE.testMs;
    const b = eE.testMs;
    if (b === a) return { startEff: sM.videoMs, slope: 1 };
    const slope = (eM.videoMs - sM.videoMs) / (b - a);
    return { startEff: sM.videoMs - a * slope, slope };
  });

  const testMsToVideoMs = (testMs: number): number => {
    const { startEff, slope } = videoMapping();
    return startEff + testMs * slope;
  };

  const videoMsToTestMs = (videoMs: number): number => {
    const { startEff, slope } = videoMapping();
    if (slope === 0) return 0;
    return (videoMs - startEff) / slope;
  };

  const videoBarRange = createMemo(() => {
    if (!isSynced()) return undefined;
    const dur = videoDurationMs();
    if (dur === null) return undefined;
    const start = videoMsToTestMs(0);
    const end = videoMsToTestMs(dur);
    return { start, end };
  });

  const timelineMarks = createMemo(
    (): { testMs: number; label: string; sync?: SyncKind }[] => {
      if (!isSynced()) return [];
      return marks().map((m) => ({
        testMs: videoMsToTestMs(m.videoMs),
        label: m.sync ?? m.id,
        sync: m.sync,
      }));
    },
  );

  const driftData = createMemo(
    (): { eventTestMs: number; driftMs: number; label: string }[] => {
      if (!isSynced()) return [];
      const points: { eventTestMs: number; driftMs: number; label: string }[] =
        [];
      for (const mark of marks()) {
        if (mark.sync !== undefined) continue;
        const idx = eventIndexForMark(mark.id);
        if (idx === undefined) continue;
        const event = props.ctx.events[idx];
        if (event === undefined) continue;
        const mappedTestMs = videoMsToTestMs(mark.videoMs);
        points.push({
          eventTestMs: event.testMs,
          driftMs: mappedTestMs - event.testMs,
          label: mark.id,
        });
      }
      points.sort((a, b) => a.eventTestMs - b.eventTestMs);
      return points;
    },
  );

  const timelineMinMs = createMemo(() => {
    const bar = videoBarRange();
    let min = -TIMELINE_PADDING_MS;
    if (bar !== undefined) {
      min = Math.min(min, bar.start - TIMELINE_PADDING_MS);
    }
    return min;
  });
  const timelineMaxMs = createMemo(() => {
    const bar = videoBarRange();
    let max = maxMs + TIMELINE_PADDING_MS;
    if (bar !== undefined) {
      max = Math.max(max, bar.end + TIMELINE_PADDING_MS);
    }
    return max;
  });

  const currentMs = getCurrentMs;

  const visibleEvents = createMemo(() =>
    props.ctx.events.filter((e) => e.testMs <= currentMs()),
  );

  // the stats panels read this rather than the full log, so scrubbing the
  // timeline rebuilds them from only what has happened so far. deferred because
  // recomputing them - the quantum sweep above all - on every animation frame
  // would make playback crawl; solid drops the intermediate values and settles
  // on the latest once the playhead stops moving
  const visibleLog = createMemo((): EventLog => ({
    ...props.ctx,
    events: visibleEvents(),
  }));
  const statsLog = createDeferred(visibleLog, { timeoutMs: 250 });

  // the hidden input's value at the playhead: the last input event's snapshot,
  // which is taken after the event but before a word commit clears the input
  const inputElementValue = createMemo((): string => {
    const events = visibleEvents();
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i];
      if (e?.type !== "input") continue;
      if ("commitsWord" in e.data && e.data.commitsWord === true) return " ";
      return e.data.inputValue === "" ? " " : e.data.inputValue;
    }
    return " ";
  });

  // keys held at the playhead: keydown adds, keyup removes
  const pressedCodes = createMemo((): ReadonlySet<string> => {
    const held = new Set<string>();
    for (const e of visibleEvents()) {
      if (e.type === "keydown") held.add(e.data.code);
      else if (e.type === "keyup") held.delete(e.data.code);
    }
    return held;
  });

  // backspace flashes in the error colour each time the playhead moves
  // forward past a deleteContentBackward input. scrubbing back doesn't flash
  const backspaceCount = createMemo(
    () =>
      visibleEvents().filter(
        (e) =>
          e.type === "input" && e.data.inputType === "deleteContentBackward",
      ).length,
  );
  const [backspaceFlash, setBackspaceFlash] = createSignal<
    KeyFlash | undefined
  >(undefined);
  createEffect(
    on(
      backspaceCount,
      (count, prev) => {
        if (prev !== undefined && count > prev) {
          setBackspaceFlash((flash) => ({
            tick: (flash?.tick ?? 0) + 1,
            correct: false,
          }));
        }
      },
      { defer: true },
    ),
  );

  const finalInputs = untrack(() =>
    inputsPerWord(props.ctx.events, props.ctx.context.targetWords.length),
  );

  const liveInputs = createMemo(() =>
    inputsPerWord(visibleEvents(), props.ctx.context.targetWords.length),
  );

  // the word the test is on at the playhead: a word commit moves to the next
  const activeWordIndex = createMemo(() => {
    const ev = visibleEvents();
    for (let i = ev.length - 1; i >= 0; i--) {
      const e = ev[i];
      if (e?.type !== "input") continue;
      const commits = "commitsWord" in e.data && e.data.commitsWord === true;
      return commits ? e.data.wordIndex + 1 : e.data.wordIndex;
    }
    return 0;
  });

  // the test words as the test page would show them at the playhead
  let simulatedWordsRef: HTMLDivElement | undefined;
  const simulatedWordRefs: HTMLElement[] = [];
  // keep the active word in view, a line of context above it
  createEffect(
    on(activeWordIndex, (index) => {
      const box = simulatedWordsRef;
      const word = simulatedWordRefs[index];
      if (box === undefined || word === undefined) return;
      box.scrollTop = Math.max(0, word.offsetTop - word.offsetHeight);
    }),
  );

  const currentWordIndex = createMemo(() => {
    const ev = visibleEvents();
    for (let i = ev.length - 1; i >= 0; i--) {
      const e = ev[i];
      if (e?.type === "input") return e.data.wordIndex;
    }
    return -1;
  });

  const visibleTypes = getVisibleTypes;

  const toggleType = (t: TestEventType): void => {
    setVisibleTypes((prev) => {
      const next = new Set(prev);
      if (next.has(t)) next.delete(t);
      else next.add(t);
      return next;
    });
  };

  const filteredEvents = createMemo(() =>
    props.ctx.events.filter((e) => visibleTypes().has(e.type)),
  );

  const filteredEventsWithIndex = createMemo(() =>
    props.ctx.events
      .map((event, originalIndex) => ({ event, originalIndex }))
      .filter(({ event }) => visibleTypes().has(event.type)),
  );

  const timelineLanes = createMemo(() =>
    buildLanes(props.ctx.events, visibleTypes()),
  );

  const currentEventIndex = createMemo(() => {
    const events = filteredEvents();
    let idx = -1;
    let best = -Infinity;
    for (let i = 0; i < events.length; i++) {
      const ms = (events[i] as TestEventNoMs).testMs;
      if (ms <= currentMs() && ms > best) {
        idx = i;
        best = ms;
      }
    }
    return idx;
  });

  // the rows re-run only when these change, not on every playhead move
  const isCurrentEvent = createSelector(currentEventIndex);
  const playedUpToMs = createMemo(() => {
    const idx = currentEventIndex();
    return idx < 0 ? -Infinity : (filteredEvents()[idx]?.testMs ?? -Infinity);
  });

  let wordsScrollEl: HTMLDivElement | undefined;
  let eventsScrollEl: HTMLDivElement | undefined;

  const scrollRowIntoView = (
    container: HTMLDivElement | undefined,
    idx: number,
  ): void => {
    if (container === undefined || idx < 0) return;
    const row = container.querySelector<HTMLElement>(`[data-row="${idx}"]`);
    if (row === null) return;
    const containerRect = container.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    const stickyHead =
      container.querySelector<HTMLElement>("thead")?.getBoundingClientRect()
        .height ?? 0;
    if (rowRect.top < containerRect.top + stickyHead) {
      container.scrollTop -= containerRect.top + stickyHead - rowRect.top;
    } else if (rowRect.bottom > containerRect.bottom) {
      container.scrollTop += rowRect.bottom - containerRect.bottom;
    }
  };

  createEffect(() => {
    scrollRowIntoView(wordsScrollEl, currentWordIndex());
  });

  createEffect(() => {
    scrollRowIntoView(eventsScrollEl, currentEventIndex());
  });

  const [timelinePlaying, setTimelinePlaying] = createSignal(false);
  let rafId: number | undefined;
  let lastFrame: number | undefined;

  const playing = createMemo(() =>
    isSynced() ? videoPlayState() : timelinePlaying(),
  );

  const stopTimelinePlay = (): void => {
    if (rafId !== undefined) cancelAnimationFrame(rafId);
    rafId = undefined;
    lastFrame = undefined;
    setTimelinePlaying(false);
  };

  const tick = (now: number): void => {
    if (lastFrame === undefined) {
      lastFrame = now;
      rafId = requestAnimationFrame(tick);
      return;
    }
    const dt = now - lastFrame;
    lastFrame = now;
    const next = currentMs() + dt;
    if (next >= timelineMaxMs()) {
      setCurrentMs(timelineMaxMs());
      stopTimelinePlay();
      return;
    }
    setCurrentMs(Math.round(next));
    rafId = requestAnimationFrame(tick);
  };

  const togglePlay = (): void => {
    if (isSynced()) {
      const el = videoEl();
      if (el === undefined) return;
      if (el.paused) {
        if (currentMs() >= timelineMaxMs()) setCurrentMs(timelineMinMs());
        void el.play().catch(() => undefined);
      } else {
        el.pause();
      }
      return;
    }
    if (timelinePlaying()) {
      stopTimelinePlay();
    } else {
      if (currentMs() >= timelineMaxMs()) setCurrentMs(timelineMinMs());
      setTimelinePlaying(true);
      lastFrame = undefined;
      rafId = requestAnimationFrame(tick);
    }
  };

  onCleanup(stopTimelinePlay);

  const stopAllPlay = (): void => {
    stopTimelinePlay();
    const el = videoEl();
    if (el !== undefined && isSynced() && !el.paused) el.pause();
  };

  const step = (delta: number): void => {
    stopAllPlay();
    const next = Math.max(
      timelineMinMs(),
      Math.min(timelineMaxMs(), currentMs() + delta),
    );
    setCurrentMs(next);
  };

  const goToStart = (): void => {
    stopAllPlay();
    setCurrentMs(timelineMinMs());
  };

  const goToEnd = (): void => {
    stopAllPlay();
    setCurrentMs(timelineMaxMs());
  };

  const goNextEvent = (): void => {
    stopAllPlay();
    const events = filteredEvents();
    let bestMs: number | null = null;
    for (const e of events) {
      if (e.testMs > currentMs() && (bestMs === null || e.testMs < bestMs)) {
        bestMs = e.testMs;
      }
    }
    setCurrentMs(bestMs ?? timelineMaxMs());
  };

  const goPrevEvent = (): void => {
    stopAllPlay();
    const events = filteredEvents();
    let bestMs: number | null = null;
    for (const e of events) {
      if (e.testMs < currentMs() && (bestMs === null || e.testMs > bestMs)) {
        bestMs = e.testMs;
      }
    }
    setCurrentMs(bestMs ?? timelineMinMs());
  };

  const onPickVideo = (e: Event): void => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (file === undefined) return;
    setVideoFile(file);
  };

  const clearVideo = (): void => {
    setVideoFile(null);
    setVideoDurationMs(null);
  };

  createEffect(() => {
    const el = videoEl();
    if (el === undefined) return;
    if (!isSynced()) return;
    if (videoPlayState()) return;
    const t = testMsToVideoMs(currentMs()) / 1000;
    if (!Number.isFinite(t) || t < 0) return;
    if (Number.isFinite(el.duration) && t > el.duration) return;
    if (Math.abs(el.currentTime - t) > 0.001) {
      el.currentTime = t;
    }
  });

  // timeupdate only fires about 4 times a second, so a playing synced video
  // drives the playhead from rAF instead
  createEffect(() => {
    const el = videoEl();
    if (el === undefined || !isSynced() || !videoPlayState()) return;
    let frame = requestAnimationFrame(function follow(): void {
      setCurrentMs(videoMsToTestMs(el.currentTime * 1000));
      frame = requestAnimationFrame(follow);
    });
    onCleanup(() => cancelAnimationFrame(frame));
  });

  const addMark = (sync?: SyncKind): void => {
    const el = videoEl();
    if (el === undefined) return;
    if (sync !== undefined && marks().some((m) => m.sync === sync)) return;
    const frameMs = videoFrameTimeMs();
    const currentMsFromEl = el.currentTime * 1000;
    const videoMs = frameMs ?? currentMsFromEl;
    setMarks([...marks(), { id: nextMarkId(), videoMs, sync }]);
  };

  const removeMark = (id: string): void => {
    setMarks(marks().filter((m) => m.id !== id));
    const next: Record<number, string> = {};
    for (const [k, v] of Object.entries(eventToMark())) {
      if (v !== id) next[Number(k)] = v;
    }
    setEventToMark(next);
  };

  const updateMarkVideoMs = (id: string, videoMs: number): void => {
    setMarks(marks().map((m) => (m.id === id ? { ...m, videoMs } : m)));
  };

  const assignMarkToEvent = (
    eventIndex: number,
    markId: string | null,
  ): void => {
    const next: Record<number, string> = {};
    for (const [k, v] of Object.entries(eventToMark())) {
      const ki = Number(k);
      if (ki === eventIndex) continue;
      if (markId !== null && v === markId) continue;
      next[ki] = v;
    }
    if (markId !== null) next[eventIndex] = markId;
    setEventToMark(next);
  };

  const createMarkAndAssignToEvent = (eventIndex: number): void => {
    if (!isSynced()) return;
    const videoMs = testMsToVideoMs(currentMs());
    const id = nextMarkId();
    setMarks([...marks(), { id, videoMs }]);
    assignMarkToEvent(eventIndex, id);
  };

  const createSyncMarkAndAssignToEvent = (
    eventIndex: number,
    sync: SyncKind,
  ): void => {
    if (marks().some((m) => m.sync === sync)) return;
    const el = videoEl();
    if (el === undefined) return;
    const frameMs = videoFrameTimeMs();
    const currentMsFromEl = el.currentTime * 1000;
    const videoMs = frameMs ?? currentMsFromEl;
    const id = nextMarkId();
    setMarks([...marks(), { id, videoMs, sync }]);
    assignMarkToEvent(eventIndex, id);
  };

  const [videoPlayState, setVideoPlayState] = createSignal(false);
  const [videoCurrentMs, setVideoCurrentMs] = createSignal(0);
  const [videoFrameTimeMs, setVideoFrameTimeMs] = createSignal<number | null>(
    null,
  );
  const [videoFps, setVideoFps] = createSignal<number>(30);
  const frameMs = (): number => 1000 / videoFps();
  const currentFrameIndex = (): number | null => {
    const t = videoFrameTimeMs();
    if (t === null) return null;
    return Math.round((t / 1000) * videoFps());
  };

  createEffect(() => {
    const el = videoEl();
    if (el === undefined) return;
    type Metadata = { mediaTime: number };
    type RVFCElement = HTMLVideoElement & {
      requestVideoFrameCallback?: (
        cb: (now: number, metadata: Metadata) => void,
      ) => number;
    };
    const rvfcEl = el as RVFCElement;
    if (typeof rvfcEl.requestVideoFrameCallback !== "function") return;
    let lastMt = -1;
    const samples: number[] = [];
    const cb = (_now: number, metadata: Metadata): void => {
      const mt = metadata.mediaTime;
      setVideoFrameTimeMs(mt * 1000);
      if (lastMt >= 0) {
        const dt = mt - lastMt;
        if (dt > 0 && dt < 0.1) {
          samples.push(1 / dt);
          if (samples.length > 30) samples.shift();
          const sorted = [...samples].sort((a, b) => a - b);
          const median = sorted[Math.floor(sorted.length / 2)];
          if (median !== undefined) setVideoFps(median);
        }
      }
      lastMt = mt;
      rvfcEl.requestVideoFrameCallback?.(cb);
    };
    rvfcEl.requestVideoFrameCallback(cb);
  });

  const seekVideoMs = (videoMs: number): void => {
    const el = videoEl();
    if (el === undefined) return;
    const dur = Number.isFinite(el.duration) ? el.duration : videoMs / 1000;
    el.currentTime = Math.max(0, Math.min(dur, videoMs / 1000));
  };

  const toggleVideoPlay = (): void => {
    const el = videoEl();
    if (el === undefined) return;
    if (el.paused) {
      void el.play().catch(() => undefined);
    } else {
      el.pause();
    }
  };

  const videoStepFrame = (delta: number): void => {
    const el = videoEl();
    if (el === undefined) return;
    el.pause();
    const t = el.currentTime + (delta * frameMs()) / 1000;
    el.currentTime = Math.max(
      0,
      Math.min(Number.isFinite(el.duration) ? el.duration : t, t),
    );
  };

  return (
    <div class="flex flex-col gap-3">
      {/* HEADER */}
      <div class="flex shrink-0 items-center justify-between gap-2">
        <Button
          variant="text"
          onClick={props.onBack}
          fa={{ icon: "fa-arrow-left" }}
          text="Back"
        />
        <Show when={isSynced()}>
          <div class="flex items-center gap-2 rounded bg-main px-3 py-1 text-xs font-bold tracking-wider text-bg uppercase">
            <span>● Synced</span>
            <span class="font-mono opacity-80">
              {videoMapping().slope.toFixed(4)}×
            </span>
          </div>
        </Show>
      </div>

      {/* TIMELINE PANEL */}
      <div class="bg-bg-secondary flex shrink-0 flex-col gap-2 rounded-lg p-3">
        <div class="flex items-center justify-between">
          <div class="text-xs tracking-wider text-sub uppercase">Timeline</div>
          <div class="font-mono text-xs text-sub">
            {currentMs().toFixed(2)} / {maxMs} ms
          </div>
        </div>
        <div class="flex items-center justify-center gap-1">
          <Button
            variant="text"
            balloon={{ text: "Go to start" }}
            fa={{ icon: "fa-fast-backward" }}
            onClick={goToStart}
          />
          <Button
            variant="text"
            balloon={{ text: "-10ms" }}
            fa={{ icon: "fa-backward" }}
            onClick={() => step(-10)}
          />
          <Button
            variant="text"
            balloon={{ text: "-1ms" }}
            fa={{ icon: "fa-chevron-left" }}
            onClick={() => step(-1)}
          />
          <Button
            variant="text"
            balloon={{ text: "Previous event" }}
            fa={{ icon: "fa-step-backward" }}
            onClick={goPrevEvent}
          />
          <Button
            variant="button"
            balloon={{ text: playing() ? "Pause" : "Play" }}
            fa={{ icon: playing() ? "fa-pause" : "fa-play" }}
            onClick={togglePlay}
          />
          <Button
            variant="text"
            balloon={{ text: "Next event" }}
            fa={{ icon: "fa-step-forward" }}
            onClick={goNextEvent}
          />
          <Button
            variant="text"
            balloon={{ text: "+1ms" }}
            fa={{ icon: "fa-chevron-right" }}
            onClick={() => step(1)}
          />
          <Button
            variant="text"
            balloon={{ text: "+10ms" }}
            fa={{ icon: "fa-forward" }}
            onClick={() => step(10)}
          />
          <Button
            variant="text"
            balloon={{ text: "Go to end" }}
            fa={{ icon: "fa-fast-forward" }}
            onClick={goToEnd}
          />
        </div>
        <Show when={driftData().length > 0}>
          <DriftChart
            data={driftData()}
            minMs={timelineMinMs()}
            maxMs={timelineMaxMs()}
          />
        </Show>
        <Timeline
          segments={timelineLanes().segments}
          totalHeight={timelineLanes().totalHeight}
          minMs={timelineMinMs()}
          maxMs={timelineMaxMs()}
          currentMs={currentMs()}
          onSeek={setCurrentMs}
          videoBar={videoBarRange()}
          marks={timelineMarks()}
        />
      </div>

      {/* FINAL RESULT PANEL */}
      <ResultPanel ctx={props.ctx} />

      {/* WPM PANEL */}
      <WpmPanel ctx={statsLog()} fullCtx={props.ctx} />

      {/* KEYMAP PANEL */}
      <div class="bg-bg-secondary flex shrink-0 flex-col gap-2 rounded-lg p-3">
        <Balloon
          class="cursor-help self-start text-xs tracking-wider text-sub uppercase"
          position="up"
          length="large"
          break
        >
          Input
        </Balloon>
        <Show
          when={getKeymapLookFromConfig()}
          fallback={<div class="text-xs text-sub">Loading layout...</div>}
        >
          {(look) => (
            <div class="flex gap-3">
              <div class="w-sm min-w-min">
                <div class="rounded bg-bg bg-sub-alt px-2 py-1 font-mono text-lg break-all whitespace-pre-wrap text-text">
                  {visualizeWhitespace(inputElementValue())}
                </div>
                <Keymap
                  {...look()}
                  // modifiers and tab can be held, so always the whole keyboard
                  shownKeys="full"
                  scale={1}
                  highlightAnimationMs={75}
                  codeHighlights={pressedCodes()}
                  codeFlashes={{ Backspace: backspaceFlash() }}
                />
              </div>
              <div class="relative min-w-0 flex-1">
                <div
                  ref={(el) => (simulatedWordsRef = el)}
                  class="absolute inset-0 flex flex-wrap content-start gap-x-3 gap-y-1 overflow-auto rounded bg-sub-alt px-3 py-2 font-mono text-xl"
                >
                  <Index each={props.ctx.context.targetWords}>
                    {(target, index) => (
                      <SimulatedWord
                        target={target()}
                        input={liveInputs()[index] ?? ""}
                        typed={index < activeWordIndex()}
                        active={index === activeWordIndex()}
                        ref={(el) => (simulatedWordRefs[index] = el)}
                      />
                    )}
                  </Index>
                </div>
              </div>
            </div>
          )}
        </Show>
      </div>

      {/* SIDE-BY-SIDE: video | words | events */}
      <div class="flex h-[70vh] min-h-0 gap-3">
        {/* VIDEO VIEWER PANEL */}
        <div class="bg-bg-secondary flex min-h-0 w-0 flex-1 flex-col gap-2 overflow-auto rounded-lg p-3">
          <div class="flex items-center justify-between gap-2">
            <div class="text-xs tracking-wider text-sub uppercase">Viewer</div>
            <div class="flex items-center gap-2">
              <input
                type="file"
                accept="video/*"
                onChange={onPickVideo}
                class="text-xs text-text"
              />
              <Show when={videoUrl() !== null}>
                <Button
                  variant="text"
                  text="Clear"
                  class="text-xs"
                  onClick={clearVideo}
                />
              </Show>
            </div>
          </div>
          <Show
            when={videoUrl() !== null}
            fallback={
              <div class="flex h-64 items-center justify-center rounded bg-bg text-xs text-sub">
                No video loaded
              </div>
            }
          >
            <div class="flex justify-center">
              <video
                ref={(el) => setVideoEl(el)}
                src={videoUrl() ?? undefined}
                class="max-h-[60vh] w-full max-w-3xl rounded bg-bg object-contain"
                muted
                onLoadedMetadata={(e) =>
                  setVideoDurationMs(e.currentTarget.duration * 1000)
                }
                onPlay={() => setVideoPlayState(true)}
                onPause={() => setVideoPlayState(false)}
                onTimeUpdate={(e) => {
                  const ct = e.currentTarget.currentTime * 1000;
                  setVideoCurrentMs(ct);
                  if (isSynced()) setCurrentMs(videoMsToTestMs(ct));
                }}
              ></video>
            </div>
            <input
              type="range"
              min="0"
              max={videoDurationMs() ?? 0}
              step="1"
              value={videoCurrentMs()}
              onInput={(e) => seekVideoMs(Number(e.currentTarget.value))}
              class="w-full"
            />
            <div class="flex items-center justify-between gap-2">
              <div
                class="font-mono text-xs text-sub"
                title="current video frame index / time @ detected fps"
              >
                {currentFrameIndex() !== null
                  ? `${currentFrameIndex()} (${(videoFrameTimeMs() ?? 0).toFixed(2)}ms @ ${videoFps().toFixed(2)}fps)`
                  : "—"}
              </div>
              <div class="flex items-center gap-1">
                <Button
                  variant="text"
                  balloon={{ text: "Previous frame" }}
                  fa={{ icon: "fa-step-backward" }}
                  onClick={() => videoStepFrame(-1)}
                />
                <Button
                  variant="button"
                  balloon={{ text: videoPlayState() ? "Pause" : "Play" }}
                  fa={{ icon: videoPlayState() ? "fa-pause" : "fa-play" }}
                  onClick={toggleVideoPlay}
                />
                <Button
                  variant="text"
                  balloon={{ text: "Next frame" }}
                  fa={{ icon: "fa-step-forward" }}
                  onClick={() => videoStepFrame(1)}
                />
              </div>
              <Button
                variant="button"
                text={isSynced() ? "Synced" : "Sync"}
                active={isSynced()}
                disabled={!isSyncable()}
                balloon={{
                  text: isSyncable()
                    ? isSynced()
                      ? "Click to unsync"
                      : "Lock video to timeline"
                    : "Both sync marks must be placed and assigned to events",
                }}
                onClick={toggleSync}
              />
            </div>
          </Show>
          <Show when={videoUrl() !== null}>
            <div class="flex flex-wrap items-center gap-2 border-t border-bg pt-2">
              <div class="text-xs tracking-wider text-sub uppercase">Marks</div>
              <Button
                variant="text"
                text="+ mark"
                class="text-xs"
                disabled={!isSynced()}
                balloon={{
                  text: isSynced()
                    ? "Add a generic mark at the current video frame"
                    : "Add and assign both sync marks first",
                }}
                onClick={() => addMark()}
              />
              <Button
                variant="text"
                text="+ start sync"
                class="text-xs"
                disabled={syncStartMark() !== undefined}
                balloon={{
                  text: "Add the start sync mark at the current video frame",
                }}
                onClick={() => addMark("start")}
              />
              <Button
                variant="text"
                text="+ end sync"
                class="text-xs"
                disabled={syncEndMark() !== undefined}
                balloon={{
                  text: "Add the end sync mark at the current video frame",
                }}
                onClick={() => addMark("end")}
              />
              <Show
                when={
                  marks().filter((m) => eventIndexForMark(m.id) === undefined)
                    .length > 0
                }
              >
                <For
                  each={marks().filter(
                    (m) => eventIndexForMark(m.id) === undefined,
                  )}
                >
                  {(mark) => (
                    <div class="flex items-center gap-1 rounded bg-bg p-1 font-mono text-xs">
                      <span class="text-text">{mark.sync ?? mark.id}</span>
                      <input
                        type="number"
                        value={mark.videoMs}
                        onInput={(e) =>
                          updateMarkVideoMs(
                            mark.id,
                            Number(e.currentTarget.value),
                          )
                        }
                        class="bg-bg-secondary w-20 rounded p-1 text-text"
                      />
                      <button
                        type="button"
                        class="cursor-pointer px-1 text-error"
                        onClick={() => removeMark(mark.id)}
                        title="Remove mark"
                      >
                        ×
                      </button>
                    </div>
                  )}
                </For>
              </Show>
            </div>
          </Show>
        </div>

        {/* INSPECTOR: words */}
        <div class="bg-bg-secondary flex min-h-0 w-0 flex-1 flex-col gap-2 rounded-lg p-3">
          <div class="text-xs tracking-wider text-sub uppercase">Words</div>
          <div
            ref={(el) => (wordsScrollEl = el)}
            class="min-h-0 flex-1 overflow-auto rounded bg-bg"
          >
            <table class="w-full text-xs">
              <thead class="sticky top-0 bg-bg">
                <tr class="text-sub">
                  <th class="w-10 p-2 text-right">#</th>
                  <th class="p-2 text-left">target</th>
                  <th class="p-2 text-left">input</th>
                </tr>
              </thead>
              <tbody>
                <For each={props.ctx.context.targetWords}>
                  {(word, i) => (
                    <tr
                      data-row={i()}
                      class={cn(
                        "border-t border-bg",
                        i() === currentWordIndex() && "bg-main/20",
                      )}
                    >
                      <td class="p-2 text-right font-mono text-sub">{i()}</td>
                      <td class="p-2 font-mono">{visualizeWhitespace(word)}</td>
                      <td class="p-2 font-mono">
                        {visualizeWhitespace(finalInputs[i()] ?? "")}
                      </td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        </div>

        {/* INSPECTOR: events */}
        <div class="bg-bg-secondary flex min-h-0 w-0 flex-[1.5] flex-col gap-2 rounded-lg p-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="text-xs tracking-wider text-sub uppercase">
              Events ({filteredEvents().length}/{props.ctx.events.length})
            </div>
            <div class="flex flex-wrap gap-2">
              <For each={EVENT_TYPES}>
                {(t) => (
                  <Button
                    variant="button"
                    active={visibleTypes().has(t)}
                    onClick={() => toggleType(t)}
                    text={t}
                    class="text-xs"
                  />
                )}
              </For>
            </div>
          </div>
          <div
            ref={(el) => (eventsScrollEl = el)}
            class="min-h-0 flex-1 overflow-auto rounded bg-bg"
          >
            <table class="w-full text-xs">
              <thead class="sticky top-0 bg-bg">
                <tr class="text-sub">
                  <th class="w-24 p-2 text-right">time</th>
                  <th class="w-24 p-2 text-left">type</th>
                  <th class="w-32 p-2 text-left">mark</th>
                  <th class="p-2 text-left">data</th>
                </tr>
              </thead>
              <tbody>
                <For each={filteredEventsWithIndex()}>
                  {({ event, originalIndex }, i) => (
                    <tr
                      data-row={i()}
                      // hot path: thousands of rows re-run as the playhead
                      // crosses events, so a plain join of fixed class names
                      // (no tailwind-merge)
                      class={`border-t border-bg${isCurrentEvent(i()) ? " bg-main/20" : ""}${event.testMs > playedUpToMs() ? " opacity-40" : ""}`}
                    >
                      <td class="p-2 text-right font-mono">
                        {event.testMs.toFixed(2)}
                      </td>
                      <td class="p-2 font-mono">{event.type}</td>
                      <td class="p-2">
                        <select
                          class="w-full rounded bg-bg p-1 font-mono text-xs text-text"
                          value={eventToMark()[originalIndex] ?? ""}
                          onChange={(e) => {
                            const v = e.currentTarget.value;
                            if (v === "") {
                              assignMarkToEvent(originalIndex, null);
                            } else if (v === "__new__") {
                              createMarkAndAssignToEvent(originalIndex);
                            } else if (v === "__new_start__") {
                              createSyncMarkAndAssignToEvent(
                                originalIndex,
                                "start",
                              );
                            } else if (v === "__new_end__") {
                              createSyncMarkAndAssignToEvent(
                                originalIndex,
                                "end",
                              );
                            } else {
                              assignMarkToEvent(originalIndex, v);
                            }
                            e.currentTarget.value =
                              eventToMark()[originalIndex] ?? "";
                          }}
                        >
                          <option value="">(none)</option>
                          <For
                            each={marks().filter((m) => {
                              const idx = eventIndexForMark(m.id);
                              return idx === undefined || idx === originalIndex;
                            })}
                          >
                            {(mark) => (
                              <option value={mark.id}>
                                {mark.sync ?? mark.id} (
                                {mark.videoMs.toFixed(0)}
                                ms)
                              </option>
                            )}
                          </For>
                          <Show
                            when={
                              videoUrl() !== null &&
                              syncStartMark() === undefined
                            }
                          >
                            <option value="__new_start__">
                              + start sync mark @ frame
                            </option>
                          </Show>
                          <Show
                            when={
                              videoUrl() !== null && syncEndMark() === undefined
                            }
                          >
                            <option value="__new_end__">
                              + end sync mark @ frame
                            </option>
                          </Show>
                          <Show when={isSynced()}>
                            <option value="__new__">
                              + new mark at playhead
                            </option>
                          </Show>
                        </select>
                      </td>
                      <td class="p-2 font-mono break-all">
                        {JSON.stringify(event.data)}
                      </td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* KEY TIMING DISTRIBUTION PANEL */}
      <DistributionPanel ctx={statsLog()} fullCtx={props.ctx} />

      {/* KEY TIMING SCATTER PANEL */}
      <ScatterPanel ctx={statsLog()} fullCtx={props.ctx} />

      {/* BIGRAM / TRIGRAM SPEED PANEL */}
      <NgramPanel ctx={statsLog()} />
    </div>
  );
}

function Timeline(props: {
  segments: TimelineSegment[];
  totalHeight: number;
  minMs: number;
  maxMs: number;
  currentMs: number;
  onSeek: (ms: number) => void;
  videoBar?: { start: number; end: number };
  marks?: { testMs: number; label: string; sync?: "start" | "end" }[];
}): JSXElement {
  const range = (): number => Math.max(props.maxMs - props.minMs, 1);
  const scale = (ms: number): number => ((ms - props.minMs) / range()) * 100;
  const dotSize = 4;
  const dotOffset = (TIMELINE_TRACK_HEIGHT - dotSize) / 2;
  const segmentYOffset = (): number =>
    props.videoBar !== undefined
      ? TIMELINE_TRACK_HEIGHT + TIMELINE_LANE_GAP
      : 0;
  const adjustedHeight = (): number => props.totalHeight + segmentYOffset();

  const zoom = getTimelineZoom;
  const setZoom = setTimelineZoom;
  let scrollEl: HTMLDivElement | undefined;
  let containerEl: HTMLDivElement | undefined;

  const seekFromPointer = (clientX: number): void => {
    if (containerEl === undefined) return;
    const rect = containerEl.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    props.onSeek(Math.round(props.minMs + pct * range()));
  };

  const onPointerDown = (e: PointerEvent): void => {
    e.preventDefault();
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    seekFromPointer(e.clientX);
  };

  const onPointerMove = (e: PointerEvent): void => {
    const el = e.currentTarget as HTMLDivElement;
    if (!el.hasPointerCapture(e.pointerId)) return;
    seekFromPointer(e.clientX);
  };

  const onPointerUp = (e: PointerEvent): void => {
    const el = e.currentTarget as HTMLDivElement;
    if (el.hasPointerCapture(e.pointerId)) {
      el.releasePointerCapture(e.pointerId);
    }
  };

  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    if (scrollEl === undefined) return;
    const rect = scrollEl.getBoundingClientRect();
    const viewX = e.clientX - rect.left;
    const contentX = viewX + scrollEl.scrollLeft;
    const oldZoom = zoom();
    const factor = e.deltaY > 0 ? 1 / 1.2 : 1.2;
    const newZoom = Math.max(1, Math.min(TIMELINE_MAX_ZOOM, oldZoom * factor));
    if (newZoom === oldZoom) return;
    setZoom(newZoom);
    requestAnimationFrame(() => {
      if (scrollEl === undefined) return;
      const newContentX = contentX * (newZoom / oldZoom);
      scrollEl.scrollLeft = newContentX - viewX;
    });
  };

  return (
    <div
      ref={(el) => (scrollEl = el)}
      class="relative w-full overflow-x-auto"
      onWheel={onWheel}
    >
      <div
        ref={(el) => (containerEl = el)}
        class="relative cursor-ew-resize touch-none overflow-hidden bg-bg select-none"
        style={{
          height: `${adjustedHeight()}px`,
          width: `${zoom() * 100}%`,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <Show when={props.videoBar}>
          {(bar) => (
            <div
              title="Video"
              class="absolute rounded-[2px] bg-sub-alt"
              style={{
                left: `${scale(bar().start)}%`,
                width: `max(${((bar().end - bar().start) / range()) * 100}%, 2px)`,
                top: "0px",
                height: `${TIMELINE_TRACK_HEIGHT}px`,
              }}
            ></div>
          )}
        </Show>
        <For each={props.segments}>
          {(seg) => {
            if (seg.kind === "bar") {
              return (
                <div
                  title={seg.label}
                  class={cn(
                    "absolute rounded-[2px]",
                    seg.bg ?? TYPE_BG[seg.type],
                  )}
                  style={{
                    left: `${scale(seg.start)}%`,
                    width: `max(${((seg.end - seg.start) / range()) * 100}%, 2px)`,
                    top: `${seg.topPx + segmentYOffset()}px`,
                    height: `${TIMELINE_TRACK_HEIGHT}px`,
                  }}
                ></div>
              );
            }
            return (
              <div
                title={seg.label}
                class={cn("absolute rounded-full", seg.bg ?? TYPE_BG[seg.type])}
                style={{
                  left: `calc(${scale(seg.start)}% - ${dotSize / 2}px)`,
                  width: `${dotSize}px`,
                  height: `${dotSize}px`,
                  top: `${seg.topPx + dotOffset + segmentYOffset()}px`,
                }}
              ></div>
            );
          }}
        </For>
        <For each={props.marks ?? []}>
          {(mark) => (
            <div
              title={mark.label}
              class={cn(
                "absolute top-0 bottom-0 w-0.5",
                mark.sync !== undefined ? "bg-main" : "bg-text",
              )}
              style={{
                left: `${scale(mark.testMs)}%`,
                transform: "translateX(-50%)",
              }}
            ></div>
          )}
        </For>
        <div
          class="absolute top-0 bottom-0 w-px bg-main"
          style={{
            left: `${scale(props.currentMs)}%`,
            transform: "translateX(-50%)",
          }}
        ></div>
      </div>
    </div>
  );
}

const HISTOGRAM_HEIGHT = 160;

type MetricKind = "spacing" | "duration";

type TooltipInfo = {
  /** full name of the stat or chart */
  name: string;
  /** lowest and highest possible value, left out where there is no one value */
  min?: string;
  max?: string;
  description: string;
  /** what real typing and bots look like, when known */
  realistic?: string;
};

function formatTooltip(tooltip: TooltipInfo): string {
  const range = [
    tooltip.min === undefined ? "" : `min: ${tooltip.min}`,
    tooltip.max === undefined ? "" : `max: ${tooltip.max}`,
  ];
  return [
    tooltip.name,
    range.filter((line) => line !== "").join("\n"),
    tooltip.description,
    tooltip.realistic ?? "",
  ]
    .filter((part) => part !== "")
    .join("\n\n");
}

type StatTooltip = Omit<TooltipInfo, "realistic"> & {
  realistic: Record<MetricKind, string>;
};

// "legit" and "bots" are the labelled logs: 6 legit (61 to 265wpm) and 5
// bots, all time 60. Few enough that the ranges are a guide, not a verdict
const STAT_TOOLTIPS = {
  n: {
    name: "Sample size",
    min: "0",
    max: "none",
    description:
      "How many values the other stats are built from: gaps between keydowns for spacing, released keys for duration.",
    realistic: {
      spacing: "A 60s test at 100wpm gives around 500, a 15s test around 125.",
      duration: "One per keypress, minus keys that were never released.",
    },
  },
  percentiles: {
    name: "10th, 50th (median) and 90th percentile",
    min: "0ms",
    max: "none",
    description:
      "The three markers on the chart. The median is the typical value, p10 to p90 is the body.",
    realistic: {
      spacing:
        "Median is roughly 12000/wpm: 120ms at 100wpm, 60ms at 200wpm. A fixed interval bot puts all three on the same number.",
      duration:
        "Legit medians: 60 to 90ms at any speed. Bots: 40 to 64ms. A constant hold puts all three on the same number.",
    },
  },
  max: {
    name: "Largest value",
    min: "0ms",
    max: "none",
    description:
      "The last bucket of the chart is open ended, so this is the only place an extreme outlier shows up.",
    realistic: {
      spacing:
        "Legit: 155 to 630ms. Bots: 115 to 299ms. Real typists stop somewhere in a test.",
      duration:
        "Legit: 146 to 302ms. Bots: 94 to 187ms. Real typists hold a key too long now and then.",
    },
  },
  mean: {
    name: "Mean (average)",
    min: "0ms",
    max: "none",
    description:
      "Sits above the median when there is a long tail of slow values.",
    realistic: {
      spacing:
        "Legit: 1.01 to 1.12× the median. Bots: 0.98 to 1.19×. Doesn't separate them.",
      duration:
        "Legit: 1.00 to 1.20× the median. Bots: 1.00 to 1.32×. Doesn't separate them.",
    },
  },
  sd: {
    name: "Standard deviation",
    min: "0ms",
    max: "none",
    description: "Absolute spread around the mean. Long pauses inflate it.",
    realistic: {
      spacing: "Legit: 23 to 66ms. Bots: 16 to 25ms. A fixed interval gives 0.",
      duration: "Legit: 17 to 37ms. Bots: 15 to 30ms. A constant hold gives 0.",
    },
  },
  cv: {
    name: "Coefficient of variation",
    min: "0",
    max: "none",
    description:
      "sd / mean: spread relative to speed. Pauses inflate it, so a bot with pauses added can match a human. Trust lo and hi over this.",
    realistic: {
      spacing: "Legit: 0.34 to 0.81. Bots: 0.35 to 0.61.",
      duration: "Legit: 0.25 to 0.45. Bots: 0.26 to 0.58.",
    },
  },
  iqr: {
    name: "Interquartile range, relative",
    min: "0",
    max: "none",
    description:
      "(p75 - p25) / p50: width of the middle half relative to the median. Like cv, but pauses can't inflate it.",
    realistic: {
      spacing: "Legit: 0.38 to 0.82. Bots: 0 to 0.49.",
      duration: "Legit: 0.27 to 0.72. Bots: 0 to 0.58.",
    },
  },
  maxOverMedian: {
    name: "Largest value over the median",
    min: "1×",
    max: "none",
    description:
      "How far the longest value is from the typical one. Hands hesitate somewhere in a test, a bot without pauses keeps this small.",
    realistic: {
      spacing: "Legit: 3.0 to 13.5×. Bots: 2.2 to 8.5×.",
      duration: "Legit: 2.1 to 4.4×. Bots: 1.5 to 4.7×.",
    },
  },
  spreadLow: {
    name: "Lower spread",
    min: "0",
    max: "1",
    description:
      "(p50 - p10) / p50: how wide the fast half of the body is. Pauses can't touch it, so it stays pinched when a bot types most of a test and a human the rest.",
    realistic: {
      spacing: "Legit: 0.37 to 0.67. Bots: 0 to 0.49.",
      duration: "Legit: 0.26 to 0.36. Bots: 0 to 0.53.",
    },
  },
  spreadHigh: {
    name: "Upper spread",
    min: "0",
    max: "none",
    description:
      "(p90 - p50) / p50: how wide the slow half of the body is. Mostly reflects how much the typist slowed down or paused.",
    realistic: {
      spacing: "Legit: 0.41 to 1.01. Bots: 0 to 0.83.",
      duration: "Legit: 0.37 to 0.94. Bots: 0 to 1.57.",
    },
  },
  tailLow: {
    name: "Lower tail",
    min: "0",
    max: "1",
    description:
      "(p10 - p1) / p50: how far the fastest tenth trails below the body. Hands tail off, a bot drawing from a fixed range stops at a hard floor and reads near 0. p1 rather than the minimum, so one stray key can't set the edge.",
    realistic: {
      spacing: "Legit: 0.24 to 0.38. Bots: 0 to 0.21.",
      duration:
        "Legit: 0.23 to 0.39. Bots: 0 to 0.79. Double letters cut holds short and can hide a floor.",
    },
  },
  tailHigh: {
    name: "Upper tail",
    min: "0",
    max: "none",
    description:
      "(p99 - p90) / p50: how far the slowest tenth trails above the body. A bot with a hard ceiling reads near 0. p99 rather than the maximum, so one long pause can't hide a ceiling.",
    realistic: {
      spacing: "Legit: 0.47 to 1.67. Bots: 0.38 to 2.46.",
      duration:
        "Legit: 0.31 to 0.98. Bots: 0.88 to 1.70, and 0.09 for one drawing holds from a fixed range.",
    },
  },
  acf1: {
    name: "Lag-1 autocorrelation",
    min: "-1",
    max: "1",
    description:
      "Does a slow value follow a slow one? Positive: yes. Negative: slow and fast alternate. 0: no memory, which is what a bot drawing every value fresh gives. Unlike the other stats in this row, it depends on the order. Brackets: how many standard errors from 0.",
    realistic: {
      spacing:
        "Legit: -0.15 to -0.10 at 130wpm and up, 0.20 at 61wpm. Bots: -0.11 to 0.06, and 0.80 for one that switched to slower typing.",
      duration:
        "Legit: -0.05 to 0.20. Bots: -0.04 to 0.12, and 0.90 for one that switched to slower typing.",
    },
  },
  runs: {
    name: "Runs test (Wald-Wolfowitz)",
    min: "none",
    max: "none",
    description:
      "How often the series crosses its own median, against chance, as a z score. Negative: slow and fast values clump. Positive: they alternate. Around 0, within about 2: no different from random.",
    realistic: {
      spacing:
        "Legit: 3.0 to 6.1σ at 130wpm and up, -3.1σ at 61wpm. Bots: -1.4 to 1.6σ.",
      duration:
        "Legit: -5.1 to 2.0σ. Bots: -2.0 to 2.9σ. Doesn't separate them.",
    },
  },
  drift: {
    name: "Drift",
    min: "0",
    max: "none",
    description:
      "Median of the last third of the test over the median of the first third. Above 1 is slowing down, below 1 is speeding up.",
    realistic: {
      spacing:
        "Legit: 0.86 to 1.12. Bots: 0.95 to 1.03. Real typists can land on 1.00 too.",
      duration: "Legit: 0.98 to 1.18. Bots: 0.95 to 1.02.",
    },
  },
  quantum: {
    name: "Quantum (timing grid)",
    min: "0.5ms (0.3)",
    max: "30ms (1)",
    description:
      "The grid the values sit on and, in brackets, how tightly. A dash means no grid was found. 1ms is firefox's clock, 8ms a 125Hz keyboard, 6.94 or 16.67ms a display's refresh, 10ms a typical timer bot.",
    realistic: {
      spacing:
        "Hardware and browsers put real typing on grids too: one legit log reads 16.84ms (0.91). If only spacing has a grid, the cause is in how the keydowns are scheduled, not in the clock.",
      duration:
        "Hardware and browsers put real typing on grids too: one legit log reads 16.88ms (0.90). The same grid on spacing points at the clock or the frame rate.",
    },
  },
  distinct: {
    name: "Distinct values",
    min: "1",
    max: "n",
    description:
      "How many different values appear. Real timings are nearly all unique on a fine clock, a bot picking from a short list gives a tiny count.",
    realistic: {
      spacing:
        "Legit: 225 to 651. Bots: 87 to 554. Firefox's whole ms clock gives around 100 for anyone.",
      duration:
        "Legit: 183 to 607. Bots: 84 to 635. Firefox's whole ms clock gives around 100 for anyone.",
    },
  },
  bell: {
    name: "Bellness (normal probability plot correlation)",
    min: "0",
    max: "1",
    description:
      "How closely the sorted values line up with a bell curve's. Spacing is measured on its logs. Drops for lopsided or spiky shapes but can't see flatness: a perfectly flat range still scores 0.98, so read it next to kurt.",
    realistic: {
      spacing:
        "Legit: 0.911 to 0.983. Bots: 0.530 to 0.982. They overlap, and the limit flags two of the legit logs.",
      duration: "Legit: 0.954 to 0.996. Bots: 0.538 to 0.985.",
    },
  },
  kurtosis: {
    name: "Excess kurtosis",
    min: "-2",
    max: "none",
    description:
      "How heavy the tails are. A bell reads 0, a flat range between two hard limits -1.20. Pauses are left out. A high value means little, a few outliers are enough.",
    realistic: {
      spacing:
        "Legit: -0.41 to 1.14. Bots: -0.18 to 26. Slower gaps around spaces hide a flat range, so a normal value clears nobody.",
      duration:
        "Legit: -0.11 to 1.80. Bots: -0.15 to 18. Double letters hide a flat range, so a normal value clears nobody.",
    },
  },
  skew: {
    name: "Skewness",
    min: "none",
    max: "none",
    description:
      "Lopsidedness. 0 is symmetric, positive is a long tail of slow values, negative a long tail of fast ones.",
    realistic: {
      spacing:
        "Legit: 0.70 to 7.07, mostly from pauses. Bots: 0.29 to 5.54. A bot that never pauses sits near 0.",
      duration:
        "Legit: 0.12 to 1.27. Bots: -0.41 to 3.92. The limit flags one of the legit logs.",
    },
  },
} satisfies Record<string, StatTooltip>;

/**
 * Every one of these flags a value that is too LOW. All the shape stats point
 * the same way: generators sit below humans on all of them, and nothing above
 * the human range is suspicious - a long tail is just someone thinking.
 *
 * Numbers set between the worst human case and the best generator case on a
 * labelled corpus of ten logs, except where noted as simulated. cv and the median only catch
 * fixed intervals and impossible speeds; the real separation is spreadLow and
 * bell, which fail on different logs and so catch different generators.
 */
type SuspicionLimits = {
  cv: number;
  spreadLow: number;
  /** flagged when fewer distinct values than this appear */
  distinct: number;
  bell: number;
  skew: number;
  /** median in ms - below this the typing is not physically possible */
  median: number;
};

// tail and sigma are deliberately not in here. they only look at p10..p90, and
// a fast typist rolls enough keys that the body of their distribution goes
// symmetric or even left leaning - real data at ~200wpm measures tail 0.92,
// lower than any generator tested, so thresholding it would flag humans
// preferentially. the pause tail the ratio ignores by design is the strongest
// human signal there is, and skew is the stat that sees it
const SUSPICIOUS: Record<MetricKind, SuspicionLimits> = {
  spacing: {
    cv: 0.15,
    spreadLow: 0.3,
    distinct: 30,
    bell: 0.93,
    skew: 0.5,
    median: 30,
  },
  duration: {
    cv: 0.1,
    spreadLow: 0.18,
    distinct: 30,
    bell: 0.85,
    skew: 0.3,
    median: 20,
  },
};

// below this the shape stats are too noisy to accuse anyone with
const MIN_SAMPLE_FOR_FLAGS = 100;

// between a flat range (-1.20) and the lowest human measured (-0.41 on
// spacing, -0.11 on holds)
const SUSPICIOUS_KURTOSIS = -0.8;

function statTooltip(
  stat: keyof typeof STAT_TOOLTIPS,
  kind: MetricKind,
): TooltipInfo {
  const { realistic, ...tooltip }: StatTooltip = STAT_TOOLTIPS[stat];
  return {
    ...tooltip,
    realistic: `${realistic[kind]} ${flagNote(stat, kind)}`,
  };
}

function flagNote(stat: keyof typeof STAT_TOOLTIPS, kind: MetricKind): string {
  const limits = SUSPICIOUS[kind];
  switch (stat) {
    case "cv":
    case "spreadLow":
    case "distinct":
    case "bell":
    case "skew":
      return `Red below ${limits[stat]}.`;
    case "kurtosis":
      return `Red below ${SUSPICIOUS_KURTOSIS}.`;
    case "percentiles":
      return `Red when the median is under ${limits.median}ms.`;
    case "n":
      return `Amber under ${MIN_SAMPLE_FOR_FLAGS}: too few to flag anything.`;
    default:
      return "Never flagged.";
  }
}

type BucketSpec = {
  /** lower edge of each bucket. the last one is open ended */
  edges: number[];
  axisTitle: string;
  /** divide every value by the median before bucketing */
  relativeToMedian: boolean;
};

/**
 * Fixed buckets, so histograms are directly comparable between event logs.
 * Spacing is bucketed as a multiple of its own median because the gap between
 * keys scales with typing speed - 12000/wpm ms - so absolute edges would put a
 * fast typist and a slow one in completely different buckets. Hold times do not
 * scale that way, they sit around 60-120ms whoever is typing, so duration uses
 * absolute milliseconds where the boundaries are physical.
 */
const BUCKETS: Record<MetricKind, BucketSpec> = {
  spacing: {
    // 0 to 3 in 0.1 steps, then 3+. every closed bucket the same width, so a
    // tall bar is a real pile up rather than a wider bucket
    edges: Array.from({ length: 31 }, (_, i) => i / 10),
    axisTitle: "× median",
    relativeToMedian: true,
  },
  duration: {
    edges: [
      0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160,
      170, 180, 190, 200,
    ],
    axisTitle: "ms",
    relativeToMedian: false,
  },
};

function bucketLabels(spec: BucketSpec): string[] {
  return spec.edges.map((edge, i) =>
    i === spec.edges.length - 1 ? `${edge}+` : `${edge}`,
  );
}

function bucketRangeLabel(spec: BucketSpec, index: number): string {
  const lower = spec.edges[index] as number;
  const upper = spec.edges[index + 1];
  const unit = spec.relativeToMedian ? "× median" : "ms";
  if (upper === undefined) return `${lower}${unit} and over`;
  return `${lower} - ${upper}${unit}`;
}

function bucketRangeMs(
  spec: BucketSpec,
  index: number,
  medianMs: number,
): string {
  const lower = (spec.edges[index] as number) * medianMs;
  const upper = spec.edges[index + 1];
  if (upper === undefined) return `${lower.toFixed(0)}ms and over`;
  return `${lower.toFixed(0)} - ${(upper * medianMs).toFixed(0)}ms`;
}

function bucketIndex(spec: BucketSpec, value: number): number {
  for (let i = spec.edges.length - 1; i >= 0; i--) {
    if (value >= (spec.edges[i] as number)) return i;
  }
  return 0;
}

/**
 * Position on the category axis for an exact value, interpolated inside its
 * bucket so the percentile markers do not just snap to bucket centres. Category
 * i spans i-0.5 to i+0.5 in index space.
 */
function categoryPosition(spec: BucketSpec, value: number): number {
  const index = bucketIndex(spec, value);
  const lower = spec.edges[index] as number;
  const upper = spec.edges[index + 1];
  if (upper === undefined) return index;
  const fraction = upper > lower ? (value - lower) / (upper - lower) : 0.5;
  return index - 0.5 + fraction;
}

function ResultPanel(props: { ctx: EventLog }): JSXElement {
  // always the whole log, not the playback cut: these are the numbers the
  // result was saved with
  const stats = createMemo(() => getResultStats(props.ctx));
  const context = (): EventLog["context"] => props.ctx.context;

  return (
    <div class="bg-bg-secondary flex shrink-0 flex-col gap-2 rounded-lg p-3">
      <Balloon
        class="cursor-help self-start text-xs tracking-wider text-sub uppercase"
        text={formatTooltip({
          name: "Final result",
          description:
            "Recomputed from the whole log with the same code that builds the saved result, so it ignores the playhead.",
        })}
        position="up"
        length="large"
        break
      >
        Final result
      </Balloon>
      <div class="flex flex-wrap gap-x-4 gap-y-1 font-mono text-sm">
        <Stat
          label="mode"
          value={`${context().mode} ${context().mode2}${context().bailedOut ? " (bailed out)" : ""}`}
          balloon={{
            name: "Test mode",
            description:
              "Mode and mode2 from the log, and whether the test was bailed out.",
          }}
        />
        <Stat
          label="wpm"
          value={stats().wpm.toFixed(2)}
          balloon={{
            name: "Words per minute",
            min: "0",
            max: "none",
            description:
              "Characters of fully correct words, plus spaces, divided by 5, per minute.",
          }}
        />
        <Stat
          label="raw"
          value={stats().rawWpm.toFixed(2)}
          balloon={{
            name: "Raw words per minute",
            min: "0",
            max: "none",
            description:
              "Every typed character, correct or not, divided by 5, per minute.",
          }}
        />
        <Stat
          label="acc"
          value={`${stats().acc.toFixed(2)}%`}
          balloon={{
            name: "Accuracy",
            min: "0%",
            max: "100%",
            description:
              "Correct inputs over all inputs, counting ones deleted later.",
            realistic: "Legit: 91 to 99%. Bots: 98 to 100%.",
          }}
        />
        <Stat
          label="time"
          value={`${stats().testDuration.toFixed(2)}s`}
          balloon={{
            name: "Test duration",
            min: "0s",
            max: "none",
            description: "From the start of the test to its end.",
          }}
        />
        <Stat
          label="chars"
          value={stats().charStats.join("/")}
          balloon={{
            name: "Characters",
            min: "0",
            max: "none",
            description: "correct / incorrect / extra / missed",
          }}
        />
        <Stat
          label="consistency"
          value={`${stats().consistency}%`}
          balloon={{
            name: "Raw consistency",
            min: "0%",
            max: "100%",
            description:
              "How even the raw wpm is from second to second. 100% is perfectly even.",
            realistic: "Legit: 81 to 91%. Bots: 76 to 93%.",
          }}
        />
        <Stat
          label="wpm cons"
          value={`${stats().wpmConsistency}%`}
          balloon={{
            name: "Wpm consistency",
            min: "0%",
            max: "100%",
            description: "How even the wpm chart is. 100% is perfectly even.",
            realistic:
              "Legit: 89 to 97%. Bots: 94 to 98%. Doesn't separate them.",
          }}
        />
        <Stat
          label="key cons"
          value={`${stats().keyConsistency}%`}
          balloon={{
            name: "Key consistency",
            min: "0%",
            max: "100%",
            description:
              "How even the gaps between keys are, last gap dropped. 100% is perfectly even.",
            realistic:
              "Legit: 21 to 66%. Bots: 39 to 65%. Doesn't separate them.",
          }}
        />
        <Stat
          label="afk"
          value={`${stats().afkDuration}s`}
          balloon={{
            name: "Time away from keyboard",
            min: "0s",
            max: "test duration",
            description: "Seconds with no keypresses.",
          }}
        />
        <Stat
          label="first key"
          value={`${stats().startToFirstKey.toFixed(0)}ms`}
          balloon={{
            name: "Start to first key",
            min: "0ms",
            max: "test duration",
            description:
              "Time from the start of the test to the first keypress.",
            realistic:
              "0ms in every labelled log: the first keypress starts the test.",
          }}
        />
        <Stat
          label="last key"
          value={`${stats().lastKeyToEnd.toFixed(0)}ms`}
          balloon={{
            name: "Last key to end",
            min: "0ms",
            max: "test duration",
            description: "Time from the last keypress to the end of the test.",
            realistic: "Legit: 8 to 636ms. Bots: 11 to 161ms.",
          }}
        />
        <Stat
          label="overlap"
          value={`${stats().keyOverlap.toFixed(0)}ms`}
          balloon={{
            name: "Key overlap time",
            min: "0ms",
            max: "test duration",
            description: "Total time two or more keys were held at once.",
            realistic:
              "Grows with speed. Legit, in 60s: 0.2s at 61wpm, 15s at 131wpm, 56s at 265wpm. Bots at 205 to 288wpm: 1 to 32s.",
          }}
        />
      </div>
    </div>
  );
}

function DistributionPanel(props: {
  ctx: EventLog;
  /** the whole log - only used to pin the bucket scale so it holds still */
  fullCtx: EventLog;
}): JSXElement {
  const spacing = createMemo(() => getKeypressSpacing(props.ctx));
  // durations are seeded with a 0 placeholder on keydown and filled in on
  // keyup, so a leftover 0 means the key was never released. mid playback that
  // also covers the key currently being held
  const durationsRaw = createMemo(() => getKeypressDurations(props.ctx));
  const unreleased = (): number => durationsRaw().filter((d) => d === 0).length;
  const durations = createMemo(() => durationsRaw().filter((d) => d > 0));

  const allSpacing = createMemo(() => getKeypressSpacing(props.fullCtx));
  const allDurations = createMemo(() =>
    getKeypressDurations(props.fullCtx).filter((d) => d > 0),
  );

  // these need both arrays at once, so they sit under the two charts rather
  // than inside either. durationsRaw keeps its 0 placeholders here on purpose -
  // dropping them would shift every later index out of alignment with spacing
  const cross = createMemo(() => computeCrossStats(spacing(), durationsRaw()));
  const keydowns = createMemo(() =>
    props.ctx.events.filter((e) => e.type === "keydown"),
  );
  // each keydown labelled by the input it produced rather than its code, so
  // logs without real codes (NoCode…) still show where the spaces are
  const keydownLabels = createMemo(() => {
    const labels: string[] = [];
    for (const e of props.ctx.events) {
      if (e.type === "keydown") {
        labels.push(e.data.code);
      } else if (e.type === "input" && labels.length > 0) {
        const last = labels.length - 1;
        if (e.data.inputType === "insertText") {
          labels[last] = e.data.data === " " ? "Space" : "Key";
        } else if (e.data.inputType.startsWith("delete")) {
          labels[last] = "Backspace";
        }
      }
    }
    return labels;
  });
  const words = createMemo(() => computeWordRhythm(keydownLabels(), spacing()));
  const tickDown = createMemo(() =>
    computePhaseLock(keydowns().map((e) => e.testMs)),
  );
  const tickUp = createMemo(() =>
    computePhaseLock(
      props.ctx.events.filter((e) => e.type === "keyup").map((e) => e.testMs),
    ),
  );
  const ratio = (value: number | null | undefined): string =>
    value === null || value === undefined ? "-" : `${value.toFixed(2)}×`;
  const lock = (value: { strength: number; z: number } | null): string =>
    value === null
      ? "-"
      : `${value.strength.toFixed(2)} (z ${value.z.toFixed(1)})`;

  const open = getDistributionOpen;
  const setOpen = setDistributionOpen;

  return (
    <div class="bg-bg-secondary flex shrink-0 flex-col gap-2 rounded-lg p-3">
      <div class="flex items-center justify-between">
        <Balloon
          class="cursor-help text-xs tracking-wider text-sub uppercase"
          text={formatTooltip({
            name: "Key timing distribution",
            description:
              "How the gaps between keydowns (keySpacing) and the hold times (keyDuration) are spread. Hover any stat for what it measures.",
            realistic:
              "Red: below the usual human range, worth a look. Amber on n: too few keys to flag anything. The legit and bot ranges come from 6 legit logs (61 to 265wpm) and 5 bots, so treat them as a guide.",
          })}
          position="up"
          length="xlarge"
          break
        >
          Key timing distribution
        </Balloon>
        <Button
          variant="text"
          fa={{ icon: open() ? "fa-chevron-up" : "fa-chevron-down" }}
          balloon={{ text: open() ? "Collapse" : "Expand" }}
          onClick={() => setOpen(!open())}
        />
      </div>
      <Show when={open()}>
        <div class="flex flex-wrap gap-3">
          <DistributionChart
            label="keySpacing"
            kind="spacing"
            values={spacing()}
            scaleValues={allSpacing()}
          />
          <DistributionChart
            label="keyDuration"
            kind="duration"
            values={durations()}
            scaleValues={allDurations()}
            note={
              unreleased() > 0
                ? `${unreleased()} unreleased excluded`
                : undefined
            }
          />
        </div>
        <div class="flex flex-wrap gap-x-3 gap-y-1 border-t border-bg pt-2 font-mono text-xs">
          <span class="text-sub">keySpacing × keyDuration</span>
          <Stat
            label="xcorr0"
            value={
              cross().lag0 === null
                ? "-"
                : `${(cross().lag0 as Significant).r.toFixed(2)} (${(cross().lag0 as Significant).sigmas.toFixed(1)}σ)`
            }
            balloon={{
              name: "Hold vs next gap correlation",
              min: "-1",
              max: "1",
              description:
                "Are keys held longer when the gap after them is longer? Measured on logs. Brackets: how many standard errors from 0.",
              realistic:
                "Legit: -0.06 to 0.20. Bots: 0.53 to 0.64 when they release each key on the next press, 0.86 for one that switched to slower typing, 0.07 when holds and gaps are drawn separately. Never flagged.",
            }}
          />
          <Stat
            label="xcorr1"
            value={
              cross().lag1 === null
                ? "-"
                : `${(cross().lag1 as Significant).r.toFixed(2)} (${(cross().lag1 as Significant).sigmas.toFixed(1)}σ)`
            }
            balloon={{
              name: "Previous gap vs hold correlation",
              min: "-1",
              max: "1",
              description:
                "Are keys held longer when the gap before them was longer? Measured on logs. Brackets: how many standard errors from 0.",
              realistic:
                "Legit: -0.19 to 0.21. Bots: -0.08 to 0.08, and 0.85 for one that switched to slower typing. Never flagged.",
            }}
          />
          <Stat
            label="overlap"
            value={
              cross().overlapRate === null
                ? "-"
                : `${((cross().overlapRate as number) * 100).toFixed(0)}%`
            }
            balloon={{
              name: "Overlap rate (rollover)",
              min: "0%",
              max: "100%",
              description:
                "Share of keys still held when the next key went down.",
              realistic:
                "Legit: 62 to 85% at 130wpm and up, 2% at 61wpm. Bots at 205 to 288wpm: 3 to 17%, and 83% for one. Fast typing with almost no overlap isn't realistic. Never flagged.",
            }}
          />
          <Stat
            label="ovl runs"
            value={
              cross().overlapRunsZ === null
                ? "-"
                : `${(cross().overlapRunsZ as number).toFixed(1)}σ`
            }
            balloon={{
              name: "Overlap runs test (Wald-Wolfowitz)",
              min: "none",
              max: "none",
              description:
                "Do overlapping keypresses come in bursts? A z score against chance. Negative: they clump. Positive: they alternate. Around 0, within about 2: random.",
              realistic:
                "Legit: -1.9 to 6.9σ. Bots: -14.4 to 7.2σ. Doesn't separate them. Never flagged.",
            }}
          />
        </div>
        <div class="flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs">
          <span class="text-sub">words</span>
          <Stat
            label="in-word cv"
            value={words()?.inWordCv.toFixed(2) ?? "-"}
            balloon={{
              name: "Coefficient of variation inside words",
              min: "0",
              max: "none",
              description:
                "sd / mean of the gaps between two letters of the same word, with pauses over 2.5× the median left out.",
              realistic:
                "Legit: 0.27 to 0.57. Bots: 0.18 to 0.37. Never flagged.",
            }}
          />
          <Stat
            label="→space"
            value={ratio(words()?.intoSpace)}
            balloon={{
              name: "Slowdown into the space",
              min: "0×",
              max: "none",
              description:
                "Median gap from the last letter of a word to the space, over the median gap inside words. Above 1 is slower.",
              realistic:
                "Legit: 0.83 to 1.49×. Bots: 0.99 to 1.19×. A bot that ignores word boundaries sits at 1. Never flagged.",
            }}
          />
          <Stat
            label="space→"
            value={ratio(words()?.outOfSpace)}
            balloon={{
              name: "Slowdown out of the space",
              min: "0×",
              max: "none",
              description:
                "Median gap from the space to the first letter of the next word, over the median gap inside words. Above 1 is slower.",
              realistic:
                "Legit: 1.02 to 1.98×. Bots: 1.00 to 1.78×. A bot that ignores word boundaries sits at 1. Never flagged.",
            }}
          />
          <span class="text-sub">os tick</span>
          <Stat
            label="down"
            value={lock(tickDown())}
            balloon={{
              name: "Keydown lock to the Windows timer tick",
              min: "0",
              max: "1",
              description:
                "How tightly keydown timestamps sit on one phase of Windows' 15.625ms tick. A bot sleeping between keys on Windows can wake on that tick. Brackets: Rayleigh z, about 1 by chance.",
              realistic:
                "Legit: 0.01 to 0.03 (z up to 1.1). Bots: 0.01 to 0.03 (z up to 1.5). No labelled bot locks to it yet. Never flagged.",
            }}
          />
          <Stat
            label="up"
            value={lock(tickUp())}
            balloon={{
              name: "Keyup lock to the Windows timer tick",
              min: "0",
              max: "1",
              description:
                "The same for keyup timestamps: a bot that schedules its releases with the same sleep can lock here too. Brackets: Rayleigh z, about 1 by chance.",
              realistic:
                "Legit: 0.01 to 0.05 (z up to 3.4). Bots: 0.01 to 0.06 (z up to 3.9). No labelled bot locks to it yet. Never flagged.",
            }}
          />
        </div>
      </Show>
    </div>
  );
}

function DistributionChart(props: {
  label: string;
  kind: MetricKind;
  values: number[];
  /** the whole log's values, used only to fix the bucket scale */
  scaleValues: number[];
  note?: string;
}): JSXElement {
  const stats = createMemo(() => computeDistStats(props.values));

  const spec = (): BucketSpec => BUCKETS[props.kind];

  // spacing buckets are multiples of the median, so every value is scaled by it
  // before being bucketed. taken from the whole log rather than what is
  // currently visible, so the buckets do not slide around underneath the bars
  // while the timeline plays
  const divisor = createMemo(() => {
    if (!spec().relativeToMedian) return 1;
    const scale = computeDistStats(props.scaleValues);
    return scale !== null && scale.p50 > 0 ? scale.p50 : 1;
  });

  const histogram = createMemo(() => {
    const bucketSpec = spec();
    const scale = divisor();
    const bins = new Array<number>(bucketSpec.edges.length).fill(0);
    for (const value of props.values) {
      const index = bucketIndex(bucketSpec, value / scale);
      bins[index] = (bins[index] as number) + 1;
    }
    const cumulative: number[] = [];
    let running = 0;
    for (const count of bins) {
      running += count;
      cumulative.push(running);
    }
    return { bins, cumulative, total: props.values.length };
  });

  // gaps between keys are multiplicative so the bell is expected on their
  // logs, hold times are already on the scale they are symmetric on
  const bell = createMemo(() =>
    computeBellness(props.values, props.kind === "spacing"),
  );

  const limits = (): SuspicionLimits => SUSPICIOUS[props.kind];

  // a small sample makes every shape number noisy, so hold the flags rather
  // than accuse someone on 40 keystrokes
  const isLow = (value: number | null, limit: number): boolean =>
    value !== null &&
    (stats()?.n ?? 0) >= MIN_SAMPLE_FOR_FLAGS &&
    value < limit;

  const chartData = createMemo(() => ({
    labels: bucketLabels(spec()),
    datasets: [
      {
        label: props.label,
        data: histogram().bins,
        backgroundColor: getTheme().main,
        borderColor: getTheme().main,
        barPercentage: 1,
        categoryPercentage: 1,
      },
    ],
  }));

  const percentileAnnotations = createMemo(() => {
    const s = stats();
    if (s === null) return {};
    const theme = getTheme();
    const line = (
      value: number,
      label: string,
      color: string,
    ): AnnotationOptions => ({
      type: "line",
      xMin: categoryPosition(spec(), value / divisor()),
      xMax: categoryPosition(spec(), value / divisor()),
      borderColor: color,
      borderWidth: 1,
      label: {
        display: true,
        content: label,
        position: "start",
        backgroundColor: theme.bg,
        color: theme.sub,
        font: { size: 9 },
        padding: 2,
      },
    });
    return {
      p10: line(s.p10, "p10", theme.sub),
      p50: line(s.p50, "p50", theme.text),
      p90: line(s.p90, "p90", theme.sub),
    };
  });

  return (
    <div class="flex min-w-80 flex-1 flex-col gap-1">
      <div class="flex items-baseline justify-between gap-2">
        <div class="font-mono text-xs text-text">{props.label}</div>
        <Show when={props.note}>
          <div class="text-xs text-sub">{props.note}</div>
        </Show>
      </div>
      <Show
        when={stats()}
        fallback={
          <div
            class="flex items-center justify-center rounded bg-bg text-xs text-sub"
            style={{ height: `${HISTOGRAM_HEIGHT}px` }}
          >
            No data
          </div>
        }
      >
        {(s) => (
          <>
            <div style={{ height: `${HISTOGRAM_HEIGHT}px` }}>
              <ChartJs
                name={`${props.label}-distribution`}
                type="bar"
                data={chartData()}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  scales: {
                    x: {
                      type: "category",
                      title: { display: true, text: spec().axisTitle },
                      grid: { offset: false },
                      // every bucket keeps its label, including empty ones -
                      // an empty bucket is itself a finding
                      ticks: {
                        autoSkip: false,
                        maxRotation: 0,
                        minRotation: 0,
                      },
                    },
                    y: {
                      beginAtZero: true,
                      title: { display: true, text: "count" },
                      ticks: { precision: 0, maxTicksLimit: 5 },
                    },
                  },
                  plugins: {
                    legend: { display: false },
                    annotation: { annotations: percentileAnnotations() },
                    tooltip: {
                      displayColors: false,
                      callbacks: {
                        title: (items) => {
                          const index = items[0]?.dataIndex;
                          if (index === undefined) return "";
                          return bucketRangeLabel(spec(), index);
                        },
                        label: (item) => {
                          const h = histogram();
                          const count = h.bins[item.dataIndex] ?? 0;
                          const cumulative = h.cumulative[item.dataIndex] ?? 0;
                          const pct = h.total > 0 ? (count / h.total) * 100 : 0;
                          const cumulativePct =
                            h.total > 0 ? (cumulative / h.total) * 100 : 0;
                          const lines = [
                            `${count} of ${h.total} (${pct.toFixed(1)}%)`,
                            `cumulative ${cumulativePct.toFixed(1)}%`,
                          ];
                          if (spec().relativeToMedian) {
                            lines.unshift(
                              `median ${s().p50.toFixed(1)}ms, so ${bucketRangeMs(spec(), item.dataIndex, divisor())}`,
                            );
                          }
                          return lines;
                        },
                      },
                    },
                  },
                }}
              />
            </div>
            <div class="flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs">
              <Stat
                label="n"
                value={String(s().n)}
                balloon={statTooltip("n", props.kind)}
                warn={s().n < MIN_SAMPLE_FOR_FLAGS}
              />
              <Stat
                label="p10/50/90"
                value={`${s().p10.toFixed(1)}/${s().p50.toFixed(1)}/${s().p90.toFixed(1)}ms`}
                balloon={statTooltip("percentiles", props.kind)}
                bad={isLow(s().p50, limits().median)}
              />
              <Stat
                label="max"
                value={`${s().max.toFixed(0)}ms`}
                balloon={statTooltip("max", props.kind)}
              />
              <Stat
                label="mean"
                value={`${s().mean.toFixed(1)}ms`}
                balloon={statTooltip("mean", props.kind)}
              />
              <Stat
                label="sd"
                value={`${s().sd.toFixed(1)}ms`}
                balloon={statTooltip("sd", props.kind)}
              />
              <Stat
                label="cv"
                value={s().cv.toFixed(2)}
                balloon={statTooltip("cv", props.kind)}
                bad={isLow(s().cv, limits().cv)}
              />
              <Stat
                label="iqr"
                value={s().iqrRelative?.toFixed(2) ?? "-"}
                balloon={statTooltip("iqr", props.kind)}
              />
              <Stat
                label="max/med"
                value={
                  s().maxOverMedian === null
                    ? "-"
                    : `${(s().maxOverMedian as number).toFixed(1)}×`
                }
                balloon={statTooltip("maxOverMedian", props.kind)}
              />
              <Stat
                label="lo"
                value={s().spreadLow?.toFixed(2) ?? "-"}
                balloon={statTooltip("spreadLow", props.kind)}
                bad={isLow(s().spreadLow, limits().spreadLow)}
              />
              <Stat
                label="hi"
                value={s().spreadHigh?.toFixed(2) ?? "-"}
                balloon={statTooltip("spreadHigh", props.kind)}
              />
              <Stat
                label="tail lo"
                value={s().tailLow?.toFixed(2) ?? "-"}
                balloon={statTooltip("tailLow", props.kind)}
              />
              <Stat
                label="tail hi"
                value={s().tailHigh?.toFixed(2) ?? "-"}
                balloon={statTooltip("tailHigh", props.kind)}
              />
              <Stat
                label="acf1"
                value={
                  s().autocorrelation === null
                    ? "-"
                    : `${(s().autocorrelation as { r: number; sigmas: number }).r.toFixed(2)} (${(s().autocorrelation as { r: number; sigmas: number }).sigmas.toFixed(1)}σ)`
                }
                balloon={statTooltip("acf1", props.kind)}
              />
              <Stat
                label="runs"
                value={
                  s().runsZ === null
                    ? "-"
                    : `${(s().runsZ as number).toFixed(1)}σ`
                }
                balloon={statTooltip("runs", props.kind)}
              />
              <Stat
                label="drift"
                value={s().drift?.toFixed(2) ?? "-"}
                balloon={statTooltip("drift", props.kind)}
              />
              <Stat
                label="quantum"
                value={
                  s().quantum === null
                    ? "-"
                    : `${(s().quantum as NonNullable<QuantumFit>).periodMs.toFixed(2)}ms (${(s().quantum as NonNullable<QuantumFit>).strength.toFixed(2)})`
                }
                balloon={statTooltip("quantum", props.kind)}
              />
              <Stat
                label="distinct"
                value={String(s().distinctCount)}
                balloon={statTooltip("distinct", props.kind)}
                bad={isLow(s().distinctCount, limits().distinct)}
              />
              <Stat
                label="bell"
                value={bell()?.toFixed(3) ?? "-"}
                balloon={statTooltip("bell", props.kind)}
                bad={isLow(bell(), limits().bell)}
              />
              <Stat
                label="kurt"
                value={s().kurtosis?.toFixed(2) ?? "-"}
                balloon={statTooltip("kurtosis", props.kind)}
                bad={isLow(s().kurtosis, SUSPICIOUS_KURTOSIS)}
              />
              <Stat
                label="skew"
                value={s().skew.toFixed(2)}
                balloon={statTooltip("skew", props.kind)}
                bad={isLow(s().skew, limits().skew)}
              />
            </div>
          </>
        )}
      </Show>
    </div>
  );
}

const SCATTER_HEIGHT = 170;
const WPM_HEIGHT = 400;

const KEY_ORDER = [
  "Backquote",
  "Digit1",
  "Digit2",
  "Digit3",
  "Digit4",
  "Digit5",
  "Digit6",
  "Digit7",
  "Digit8",
  "Digit9",
  "Digit0",
  "Minus",
  "Equal",
  "Tab",
  "KeyQ",
  "KeyW",
  "KeyE",
  "KeyR",
  "KeyT",
  "KeyY",
  "KeyU",
  "KeyI",
  "KeyO",
  "KeyP",
  "BracketLeft",
  "BracketRight",
  "Backslash",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyF",
  "KeyG",
  "KeyH",
  "KeyJ",
  "KeyK",
  "KeyL",
  "Semicolon",
  "Quote",
  "IntlBackslash",
  "KeyZ",
  "KeyX",
  "KeyC",
  "KeyV",
  "KeyB",
  "KeyN",
  "KeyM",
  "Comma",
  "Period",
  "Slash",
  "Space",
  "Enter",
];

const KEY_LABELS: Record<string, string> = {
  Space: "␣",
  Enter: "⏎",
  Tab: "⇥",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Semicolon: ";",
  Quote: "'",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  IntlBackslash: "\\",
  Minus: "-",
  Equal: "=",
  Backquote: "`",
};

function keyLabel(code: string): string {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  return KEY_LABELS[code] ?? code;
}

function percentileOf(values: number[], p: number): number {
  if (values.length === 0) return 1;
  const sorted = [...values].sort((a, b) => a - b);
  return Math.max(sorted[Math.floor(p * (sorted.length - 1))] as number, 1);
}

// Acklam's inverse normal CDF, used to place the theoretical quantiles on the
// Q-Q plot
type ScatterPoint = { x: number; y: number };

function ScatterPanel(props: {
  ctx: EventLog;
  /** the whole log - only used to fix the axis bounds so they hold still */
  fullCtx: EventLog;
}): JSXElement {
  const open = getScatterOpen;
  const setOpen = setScatterOpen;

  const spacing = createMemo(() => getKeypressSpacing(props.ctx));
  const durations = createMemo(() => getKeypressDurations(props.ctx));

  // axes come from the whole log so points fill into a fixed frame instead of
  // the scales lurching about with three points on screen
  const allSpacing = createMemo(() => getKeypressSpacing(props.fullCtx));
  const allDurations = createMemo(() => getKeypressDurations(props.fullCtx));

  const keydownCodes = createMemo(() => {
    const codes: string[] = [];
    for (const event of props.ctx.events) {
      if (event.type === "keydown") codes.push(event.data.code);
    }
    return codes;
  });

  // real keystrokes only - automatic inputs (delete on error, auto indent) have
  // no keypress behind them and reuse the triggering keystroke's timestamp
  const inserts = createMemo(() => {
    const list: { testMs: number; charIndex: number }[] = [];
    for (const event of props.ctx.events) {
      if (
        event.type === "input" &&
        event.data.inputType.startsWith("insert") &&
        event.data.automatic !== true
      ) {
        list.push({ testMs: event.testMs, charIndex: event.data.charIndex });
      }
    }
    return list;
  });

  const lagPoints = (): ScatterPoint[] => {
    const points: ScatterPoint[] = [];
    const values = spacing();
    for (let i = 0; i + 1 < values.length; i++) {
      points.push({
        x: values[i] as number,
        y: values[i + 1] as number,
      });
    }
    return points;
  };

  const indexPoints = (): ScatterPoint[] =>
    spacing().map((value, i) => ({ x: i, y: value }));

  const holdFlightPoints = (): ScatterPoint[] => {
    const points: ScatterPoint[] = [];
    const gaps = spacing();
    const holds = durations();
    for (let i = 0; i < gaps.length; i++) {
      const hold = holds[i];
      if (hold === undefined || hold <= 0) continue;
      points.push({ x: gaps[i] as number, y: hold });
    }
    return points;
  };

  /**
   * One column per physical key. Takes the values rather than reading holds
   * directly, because both arrays are indexed by keypress: durations[i] is the
   * hold of key i and spacing[i] is the gap that follows it, so the same
   * grouping works for either.
   */
  const perKey = (
    values: number[],
  ): { labels: string[]; points: ScatterPoint[] } => {
    const byCode = new Map<string, number[]>();
    const codes = keydownCodes();
    for (let i = 0; i < codes.length; i++) {
      const value = values[i];
      const code = codes[i];
      if (value === undefined || value <= 0 || code === undefined) continue;
      const list = byCode.get(code) ?? [];
      list.push(value);
      byCode.set(code, list);
    }
    const columns = [...byCode.keys()]
      .filter((code) => (byCode.get(code) as number[]).length >= 3)
      .sort((a, b) => {
        const ai = KEY_ORDER.indexOf(a);
        const bi = KEY_ORDER.indexOf(b);
        return (
          (ai === -1 ? KEY_ORDER.length : ai) -
          (bi === -1 ? KEY_ORDER.length : bi)
        );
      });
    const points: ScatterPoint[] = [];
    columns.forEach((code, columnIndex) => {
      (byCode.get(code) as number[]).forEach((value, occurrence) => {
        // deterministic spread so repeats on the same key do not stack into one
        // dot and hide how wide that key's spread is
        points.push({
          x: columnIndex + ((occurrence % 5) - 2) * 0.07,
          y: value,
        });
      });
    });
    return { labels: columns.map(keyLabel), points };
  };

  /**
   * The lognormal being compared against, fitted straight from the log mean and
   * log spread of the sample. Sigma comes back with the points because it is
   * the parameter of this fit - it belongs on this chart as context, not in the
   * stat row where it reads as a verdict.
   */
  const lognormalFit = createMemo(
    (): {
      points: ScatterPoint[];
      sigma: number | null;
    } => {
      const values = spacing()
        .filter((v) => v > 0)
        .sort((a, b) => a - b);
      if (values.length < 5) return { points: [], sigma: null };
      const logs = values.map((v) => Math.log(v));
      const mean = logs.reduce((a, b) => a + b, 0) / logs.length;
      const sigma = Math.sqrt(
        logs.reduce((a, b) => a + (b - mean) ** 2, 0) / logs.length,
      );
      return {
        points: values.map((value, i) => ({
          x: Math.exp(mean + sigma * probit((i + 0.5) / values.length)),
          y: value,
        })),
        sigma,
      };
    },
  );

  const charPositionPoints = (): ScatterPoint[] => {
    const points: ScatterPoint[] = [];
    const list = inserts();
    for (let i = 1; i < list.length; i++) {
      const previous = list[i - 1] as { testMs: number; charIndex: number };
      const current = list[i] as { testMs: number; charIndex: number };
      points.push({
        x: current.charIndex,
        y: current.testMs - previous.testMs,
      });
    }
    return points;
  };

  const holdPerKey = createMemo(() => perKey(durations()));
  const spacingPerKey = createMemo(() => perKey(spacing()));

  const releaseOffsets = createMemo(() =>
    getReleaseOffsets(spacing(), durations()),
  );
  const [showReleaseEnds, setShowReleaseEnds] = createSignal(true);
  // everything outside the range lands in the end bars, so a log whose
  // releases all sit far from the next press still shows where they went
  // plotted as overlap - release minus next press - so released early reads
  // left and still held reads right. Bins are (start, end], which keeps a
  // release on the same ms as the next press on the released side
  const releaseOffsetBins = createMemo(() => {
    const range = RELEASE_OFFSET_RANGE_MS;
    const { starts } = binValues([], -range, range, NEAR_ZERO_STEP_MS);
    const counts = new Array<number>(starts.length).fill(0);
    const last = counts.length - 1;
    for (const offset of releaseOffsets()) {
      const overlap = -offset;
      let index =
        Math.ceil(
          Math.round(((overlap + range) / NEAR_ZERO_STEP_MS) * 100) / 100,
        ) - 1;
      if (index < 0 || index > last) {
        if (!showReleaseEnds()) continue;
        index = index < 0 ? 0 : last;
      }
      counts[index] = (counts[index] as number) + 1;
    }
    return { starts, counts };
  });
  const releaseBalance = createMemo(() =>
    getReleaseBalance(releaseOffsets(), RELEASE_WINDOW_MS),
  );

  const keyEventIntervals = createMemo(() => getKeyEventIntervals(props.ctx));
  const intervalBins = createMemo(() => {
    const { pressToRelease, releaseToPress } = keyEventIntervals();
    const bin = (values: number[]): { starts: number[]; counts: number[] } =>
      binValues(values, 0, KEY_EVENT_INTERVAL_RANGE_MS, NEAR_ZERO_STEP_MS);
    return {
      pressToRelease: bin(pressToRelease),
      releaseToPress: bin(releaseToPress),
    };
  });
  const countBelow = (values: number[], ms: number): number =>
    values.filter((value) => value < ms).length;

  const percent = (share: number): string => `${(share * 100).toFixed(1)}%`;

  const spacingUpper = (): number => percentileOf(allSpacing(), 0.95);
  const durationUpper = (): number =>
    percentileOf(
      allDurations().filter((d) => d > 0),
      0.98,
    );

  return (
    <div class="bg-bg-secondary flex shrink-0 flex-col gap-2 rounded-lg p-3">
      <div class="flex items-center justify-between">
        <Balloon
          class="cursor-help text-xs tracking-wider text-sub uppercase"
          text={formatTooltip({
            name: "Timing scatter",
            description: "The same key timing as shapes instead of numbers.",
            realistic:
              "Useful from around 500 keystrokes (a 60s test), only suggestive on a short one.",
          })}
          position="up"
          length="xlarge"
          break
        >
          Timing scatter ({spacing().length} keystrokes)
        </Balloon>
        <Button
          variant="text"
          fa={{ icon: open() ? "fa-chevron-up" : "fa-chevron-down" }}
          balloon={{ text: open() ? "Collapse" : "Expand" }}
          onClick={() => setOpen(!open())}
        />
      </div>
      <Show when={open()}>
        <div class="grid max-h-[50vh] grid-cols-1 gap-3 overflow-auto md:grid-cols-2 xl:grid-cols-3">
          <ScatterChart
            title="1. lag plot"
            balloon={{
              name: "Lag plot",
              description: "Each gap against the one after it.",
              realistic:
                "Humans give an uneven cloud that thins out at the edges. A bot drawing gaps from a fixed range gives a block with hard edges, and one on a timer a grid of dots. A whole ms clock (firefox) also gives a grid.",
            }}
            points={lagPoints()}
            xTitle="spacing i (ms)"
            yTitle="spacing i+1 (ms)"
            xMax={spacingUpper()}
            yMax={spacingUpper()}
          />
          <ScatterChart
            title="2. spacing over time"
            balloon={{
              name: "Spacing over time",
              description: "Every gap in order.",
              realistic:
                "Humans give a fuzzy band that wanders, with isolated spikes. A bot gives a ribbon of constant thickness with a hard lower edge, or horizontal stripes when it runs on a timer.",
            }}
            points={indexPoints()}
            xTitle="keystroke"
            yTitle="spacing (ms)"
            yMax={percentileOf(allSpacing(), 0.98)}
          />
          <ScatterChart
            title="3. hold vs flight"
            balloon={{
              name: "Hold vs flight",
              description:
                "How long each key was held against the gap to the next key. Points above the dashed line overlap: the next key went down before this one came up.",
              realistic:
                "Fast typists sit mostly above the line. Points packed on the line mean keys are released on the next press, which no hand does. A constant hold gives a flat horizontal band.",
            }}
            points={holdFlightPoints()}
            xTitle="spacing to next key (ms)"
            yTitle="hold (ms)"
            xMax={spacingUpper()}
            yMax={durationUpper()}
            identityLine
          />
          <ScatterChart
            title="4. hold per key"
            balloon={{
              name: "Hold per key",
              description:
                "One column of hold times per physical key, in keyboard order, for keys pressed at least 3 times.",
              realistic:
                "Humans hold some keys longer than others, so the columns differ. A bot usually gives every column the same range.",
            }}
            points={holdPerKey().points}
            xTitle="key"
            yTitle="hold (ms)"
            yMax={durationUpper()}
            xTickLabels={holdPerKey().labels}
          />
          <ScatterChart
            title={`5. Q-Q vs lognormal${lognormalFit().sigma === null ? "" : ` (σ ${(lognormalFit().sigma as number).toFixed(2)})`}`}
            balloon={{
              name: "Quantile-quantile plot against a lognormal",
              min: "σ 0",
              max: "none",
              description:
                "Observed gaps against what a lognormal with the same spread predicts. On the dashed line is a perfect fit. σ in the title is the spread on a log scale.",
              realistic:
                "Human σ runs about 0.3 to 0.7. A curve away from the line shows where the shape differs, a step means two kinds of timing are mixed.",
            }}
            points={lognormalFit().points}
            xTitle="lognormal quantile (ms)"
            yTitle="observed (ms)"
            xMax={percentileOf(allSpacing(), 0.98)}
            yMax={percentileOf(allSpacing(), 0.98)}
            identityLine
          />
          <ScatterChart
            title="6. spacing by char position"
            balloon={{
              name: "Spacing by character position",
              description:
                "Time to type each character against its position in the word.",
              realistic:
                "Humans are usually slower at position 0, where a new word starts. A bot that ignores word boundaries gives a flat band, but some add a delay there.",
            }}
            points={charPositionPoints()}
            xTitle="char index in word"
            yTitle="spacing (ms)"
            yMax={percentileOf(allSpacing(), 0.98)}
          />
          <ScatterChart
            title="7. spacing per key"
            balloon={{
              name: "Spacing per key",
              description:
                "One column of gaps per physical key, in keyboard order, for keys pressed at least 3 times. It's the gap after each key, so how long that key takes to move on from.",
              realistic:
                "Humans differ a lot per key, since the next key may be easy or awkward to reach. A bot usually gives every column the same range, except maybe space.",
            }}
            points={spacingPerKey().points}
            xTitle="key"
            yTitle="spacing to next key (ms)"
            yMax={spacingUpper()}
            xTickLabels={spacingPerKey().labels}
          />
          <NearZeroHistogram
            title="8. release vs next press"
            balloon={{
              name: "Release vs next press",
              description: `Hold minus the gap to the next key, in ${NEAR_ZERO_STEP_MS}ms bins. Left of 0 the key was released before the next press, right of 0 it was still held. The first and last bars also count everything further out.`,
              realistic:
                "Humans run smoothly across 0 with both sides filled. A spike just left of 0, or one side empty, means releases are timed against presses. Regular spikes on both sides are the clock (frame batching, firefox's whole ms).",
            }}
            stats={
              releaseBalance() === null
                ? undefined
                : `${RELEASE_WINDOW_MS}ms before ${percent((releaseBalance() as { before: number }).before)}, ${RELEASE_WINDOW_MS}ms after ${percent((releaseBalance() as { after: number }).after)}`
            }
            starts={releaseOffsetBins().starts}
            series={[
              {
                label: "keys",
                counts: releaseOffsetBins().counts,
                color: getTheme().main,
              },
            ]}
            xTitle="← released before next press · still held after next press →"
            zeroLine
            openEnds={showReleaseEnds()}
            action={
              <Button
                variant="text"
                class="text-xs"
                text={showReleaseEnds() ? "hide ends" : "show ends"}
                balloon={{
                  text: showReleaseEnds()
                    ? `Stop counting releases beyond ±${RELEASE_OFFSET_RANGE_MS}ms in the end bars`
                    : `Count releases beyond ±${RELEASE_OFFSET_RANGE_MS}ms in the end bars`,
                }}
                onClick={() => setShowReleaseEnds(!showReleaseEnds())}
              />
            }
          />
          <NearZeroHistogram
            title="9. press / release intervals"
            balloon={{
              name: "Press / release intervals",
              description: `Time between neighbouring key events of different types, whatever the keys, below ${KEY_EVENT_INTERVAL_RANGE_MS}ms in ${NEAR_ZERO_STEP_MS}ms bins. press → release: a key came up right after a key went down. release → press: the other way round.`,
              realistic:
                "At speed, humans have plenty of both near 0. A tool that keeps releases away from presses leaves press → release empty for the first few ms.",
            }}
            stats={`under ${RELEASE_WINDOW_MS}ms: press → release ${countBelow(keyEventIntervals().pressToRelease, RELEASE_WINDOW_MS)} of ${keyEventIntervals().pressToRelease.length}, release → press ${countBelow(keyEventIntervals().releaseToPress, RELEASE_WINDOW_MS)} of ${keyEventIntervals().releaseToPress.length}`}
            starts={intervalBins().pressToRelease.starts}
            series={[
              {
                label: "press → release",
                counts: intervalBins().pressToRelease.counts,
                color: getTheme().main,
              },
              {
                label: "release → press",
                counts: intervalBins().releaseToPress.counts,
                color: getTheme().sub,
              },
            ]}
            xTitle="interval (ms)"
          />
        </div>
      </Show>
    </div>
  );
}

function ScatterChart(props: {
  title: string;
  balloon: TooltipInfo;
  points: ScatterPoint[];
  xTitle: string;
  yTitle: string;
  xMax?: number;
  yMax?: number;
  xTickLabels?: string[];
  identityLine?: boolean;
}): JSXElement {
  const annotations = createMemo(() => {
    if (props.identityLine !== true) return {};
    const limit = Math.min(props.xMax ?? Infinity, props.yMax ?? Infinity);
    if (!Number.isFinite(limit)) return {};
    const identity: AnnotationOptions = {
      type: "line",
      xMin: 0,
      yMin: 0,
      xMax: limit,
      yMax: limit,
      borderColor: getTheme().sub,
      borderWidth: 1,
      borderDash: [4, 4],
    };
    return { identity };
  });

  return (
    <div class="flex flex-col gap-1">
      <Balloon
        class="cursor-help font-mono text-xs text-text underline decoration-sub decoration-dotted underline-offset-2"
        text={formatTooltip(props.balloon)}
        position="up"
        length="xlarge"
        break
      >
        {props.title}
      </Balloon>
      <Show
        when={props.points.length > 0}
        fallback={
          <div
            class="flex items-center justify-center rounded bg-bg text-xs text-sub"
            style={{ height: `${SCATTER_HEIGHT}px` }}
          >
            No data
          </div>
        }
      >
        <div style={{ height: `${SCATTER_HEIGHT}px` }}>
          <ChartJs
            name={props.title}
            type="scatter"
            data={{
              datasets: [
                {
                  label: props.title,
                  data: props.points,
                  backgroundColor: getTheme().main,
                  borderColor: getTheme().main,
                  pointRadius: 1.5,
                  pointHoverRadius: 4,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              scales: {
                x: {
                  type: "linear",
                  min: 0,
                  max: props.xMax,
                  title: { display: true, text: props.xTitle },
                  ticks:
                    props.xTickLabels !== undefined
                      ? {
                          stepSize: 1,
                          autoSkip: false,
                          maxRotation: 90,
                          minRotation: 90,
                          font: { size: 8 },
                          callback: (value) =>
                            props.xTickLabels?.[Math.round(Number(value))] ??
                            "",
                        }
                      : { maxTicksLimit: 6 },
                },
                y: {
                  type: "linear",
                  min: 0,
                  max: props.yMax,
                  title: { display: true, text: props.yTitle },
                  ticks: { maxTicksLimit: 5 },
                },
              },
              plugins: {
                legend: { display: false },
                annotation: { annotations: annotations() },
                tooltip: {
                  displayColors: false,
                  callbacks: {
                    label: (item) => {
                      const point = item.raw as ScatterPoint;
                      const x =
                        props.xTickLabels !== undefined
                          ? (props.xTickLabels[Math.round(point.x)] ?? "")
                          : point.x.toFixed(1);
                      return `${props.xTitle}: ${x}, ${props.yTitle}: ${point.y.toFixed(1)}`;
                    },
                  },
                },
              },
            }}
          />
        </div>
      </Show>
    </div>
  );
}

/** range of chart 8, either side of the next press */
const RELEASE_OFFSET_RANGE_MS = 30;
/** range of chart 9, from 0 */
const KEY_EVENT_INTERVAL_RANGE_MS = 20;
const NEAR_ZERO_STEP_MS = 0.5;
/** "right around the next press" in the stat lines of charts 8 and 9 */
const RELEASE_WINDOW_MS = 4;

/**
 * A fine histogram near 0 ms, one or more series side by side. Bars rather
 * than a curve: an empty bin is the finding these charts exist for.
 */
function NearZeroHistogram(props: {
  title: string;
  balloon: TooltipInfo;
  /** one line of numbers under the title */
  stats?: string;
  /** bin start values, in ms */
  starts: number[];
  series: { label: string; counts: number[]; color: string }[];
  xTitle: string;
  /** mark 0 with a line */
  zeroLine?: boolean;
  /** the first and last bars also hold everything beyond them */
  openEnds?: boolean;
  /** shown beside the title */
  action?: JSXElement;
}): JSXElement {
  const total = (): number =>
    props.series.reduce(
      (sum, series) => sum + series.counts.reduce((a, b) => a + b, 0),
      0,
    );

  const annotations = createMemo(() => {
    if (props.zeroLine !== true) return {};
    const index = props.starts.indexOf(0);
    if (index === -1) return {};
    const zero: AnnotationOptions = {
      type: "line",
      // category scale: bin i is centred on i, so its left edge is i - 0.5
      xMin: index - 0.5,
      xMax: index - 0.5,
      borderColor: getTheme().sub,
      borderWidth: 1,
      borderDash: [4, 4],
    };
    return { zero };
  });

  return (
    <div class="flex flex-col gap-1">
      <div class="flex items-center justify-between gap-2">
        <Balloon
          class="cursor-help font-mono text-xs text-text underline decoration-sub decoration-dotted underline-offset-2"
          text={formatTooltip(props.balloon)}
          position="up"
          length="xlarge"
          break
        >
          {props.title}
        </Balloon>
        {props.action}
      </div>
      <Show when={props.stats}>
        <div class="font-mono text-xs text-sub">{props.stats}</div>
      </Show>
      <Show when={props.series.length > 1}>
        <div class="flex gap-3 font-mono text-xs text-sub">
          <For each={props.series}>
            {(series) => (
              <div class="flex items-center gap-1">
                <div
                  class="h-2 w-2 rounded-sm"
                  style={{ "background-color": series.color }}
                ></div>
                {series.label}
              </div>
            )}
          </For>
        </div>
      </Show>
      <Show
        when={total() > 0}
        fallback={
          <div
            class="flex items-center justify-center rounded bg-bg text-xs text-sub"
            style={{ height: `${SCATTER_HEIGHT}px` }}
          >
            No data
          </div>
        }
      >
        <div style={{ height: `${SCATTER_HEIGHT}px` }}>
          <ChartJs
            name={props.title}
            type="bar"
            data={{
              labels: props.starts.map(String),
              datasets: props.series.map((series) => ({
                label: series.label,
                data: series.counts,
                backgroundColor: series.color,
                borderColor: series.color,
                barPercentage: 1,
                categoryPercentage: props.series.length > 1 ? 0.9 : 1,
              })),
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              scales: {
                x: {
                  type: "category",
                  title: { display: true, text: props.xTitle },
                  ticks: {
                    autoSkip: false,
                    maxRotation: 0,
                    minRotation: 0,
                    // a label every 5 ms
                    callback: (_value, index) => {
                      const start = props.starts[index];
                      if (props.openEnds === true) {
                        if (index === 0) return `≤${start}`;
                        if (index === props.starts.length - 1) {
                          return `${(start ?? 0) + NEAR_ZERO_STEP_MS}+`;
                        }
                      }
                      return start !== undefined && start % 5 === 0
                        ? String(start)
                        : "";
                    },
                  },
                },
                y: {
                  beginAtZero: true,
                  title: { display: true, text: "count" },
                  ticks: { precision: 0, maxTicksLimit: 5 },
                },
              },
              plugins: {
                // drawn above the chart instead: the viewer's chart setup
                // does not show chart.js legends
                legend: { display: false },
                annotation: { annotations: annotations() },
                tooltip: {
                  callbacks: {
                    title: (items) => {
                      const index = items[0]?.dataIndex ?? -1;
                      const start = props.starts[index];
                      if (start === undefined) return "";
                      const end = start + NEAR_ZERO_STEP_MS;
                      if (props.openEnds === true) {
                        if (index === 0) return `below ${end}ms`;
                        if (index === props.starts.length - 1) {
                          return `${start}ms and above`;
                        }
                      }
                      return `${start} to ${end}ms`;
                    },
                    label: (item) => `${item.dataset.label}: ${item.raw}`,
                  },
                },
              },
            }}
          />
        </div>
      </Show>
    </div>
  );
}

type TypedChar = {
  testMs: number;
  correct: boolean;
  commitsWord: boolean;
  /** an incorrect character that a later delete removed */
  corrected: boolean;
};

/** every real character typed - automatic inputs have no keypress */
function typedChars(ctx: EventLog): TypedChar[] {
  const chars: TypedChar[] = [];
  // incorrect characters still in the input, with where they sit
  let live: { char: TypedChar; wordIndex: number; charIndex: number }[] = [];
  for (const event of ctx.events) {
    if (event.type !== "input") continue;
    const data = event.data;
    if (!("correct" in data)) {
      // a delete leaves its word holding inputValue, and every later word empty
      live = live.filter((entry) => {
        const removed =
          entry.wordIndex > data.wordIndex ||
          (entry.wordIndex === data.wordIndex &&
            entry.charIndex >= data.inputValue.length);
        if (removed) entry.char.corrected = true;
        return !removed;
      });
      continue;
    }
    if (data.automatic === true) continue;
    const char: TypedChar = {
      testMs: event.testMs,
      correct: data.correct,
      commitsWord: data.commitsWord === true,
      corrected: false,
    };
    chars.push(char);
    if (!data.correct) {
      live.push({ char, wordIndex: data.wordIndex, charIndex: data.charIndex });
    }
  }
  return chars;
}

type ErrorPoint = ScatterPoint & { corrected: boolean };

const WPM_LINES = ["wpm", "raw", "burst", "errors"] as const;
type WpmLine = (typeof WPM_LINES)[number];

/**
 * At every typed character, from the start of the test: wpm, counted the way
 * the result counts it - only words typed correctly, so a mistake left in a
 * word drops the whole word - and raw (every character typed). burst is one point per committed word: the characters since the
 * previous commit, space included, over the time since it. errors marks
 * each incorrect character on the wpm line, flagged if it was later deleted;
 * ones typed before that line starts go on its first point. Characters, not
 * keydowns, so modifiers and backspaces count as time spent rather than
 * progress.
 */
function wpmSeries(ctx: EventLog): Record<
  Exclude<WpmLine, "errors">,
  ScatterPoint[]
> & {
  errors: ErrorPoint[];
} {
  const series: Record<Exclude<WpmLine, "errors">, ScatterPoint[]> & {
    errors: ErrorPoint[];
  } = {
    wpm: [],
    raw: [],
    burst: [],
    errors: [],
  };
  const chars = typedChars(ctx);
  const correctWordChars = getCorrectWordCharsAt(
    ctx,
    chars.map((char) => char.testMs),
  );
  // x is how many keys had gone down by each character
  const keydownMs = ctx.events
    .filter((e) => e.type === "keydown")
    .map((e) => e.testMs);
  let keydowns = 0;
  // incorrect characters typed before the wpm line starts
  let earlyErrors: TypedChar[] = [];
  const toWpm = (count: number, ms: number): number => count / 5 / (ms / 60000);
  let wordStartMs = 0;
  let wordChars = 0;
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i] as TypedChar;
    const t = char.testMs;
    while (
      keydowns < keydownMs.length &&
      (keydownMs[keydowns] as number) <= t
    ) {
      keydowns++;
    }
    const x = keydowns;
    wordChars++;
    // the first key starts the test at 0ms, where wpm is undefined
    if (t > 0) {
      const wpm = { x, y: toWpm(correctWordChars[i] ?? 0, t) };
      series.wpm.push(wpm);
      series.raw.push({ x, y: toWpm(i + 1, t) });
      if (!char.correct) earlyErrors.push(char);
      for (const error of earlyErrors) {
        series.errors.push({ ...wpm, corrected: error.corrected });
      }
      earlyErrors = [];
    } else if (!char.correct) {
      earlyErrors.push(char);
    }
    if (char.commitsWord) {
      if (t > wordStartMs) {
        series.burst.push({ x, y: toWpm(wordChars, t - wordStartMs) });
      }
      wordStartMs = t;
      wordChars = 0;
    }
  }
  return series;
}

function WpmPanel(props: {
  ctx: EventLog;
  /** the whole log - only used to fix the axis bounds so they hold still */
  fullCtx: EventLog;
}): JSXElement {
  const [hidden, setHidden] = createSignal<ReadonlySet<WpmLine>>(new Set());
  const toggle = (line: WpmLine): void => {
    const next = new Set(hidden());
    if (next.has(line)) next.delete(line);
    else next.add(line);
    setHidden(next);
  };
  const series = createMemo(() => wpmSeries(props.ctx));
  const full = createMemo(() => wpmSeries(props.fullCtx));
  const xMax = (): number =>
    Math.max(
      props.fullCtx.events.filter((e) => e.type === "keydown").length,
      1,
    );
  const [fromZero, setFromZero] = createSignal(true);
  // ChartJs only redraws when its data changes, so a new y range on its own
  // (from 0 / from lowest) is pushed to the chart here
  const [chart, setChart] = createSignal<Chart<"line"> | undefined>();
  createEffect(() => {
    const instance = chart();
    const min = yMin();
    const max = yMax();
    const y = instance?.options.scales?.["y"];
    if (instance === undefined || y === undefined) return;
    if (y.min === min && y.max === max) return;
    y.min = min;
    y.max = max;
    instance.update("none");
  });
  const shownValues = createMemo(() =>
    WPM_LINES.filter(
      (line) => line !== "errors" && !hidden().has(line),
    ).flatMap((line) => full()[line].map((p) => p.y)),
  );
  // the top of the whole run over the lines on show, ignoring the odd burst
  // so it doesn't flatten everything else
  const yMax = (): number => {
    const values = shownValues();
    if (values.length === 0) return 100;
    return Math.ceil(percentileOf(values, 0.99) / 25) * 25 + 25;
  };
  // from 0, or from the lowest point of the lines on show
  const yMin = (): number => {
    const values = shownValues();
    if (fromZero() || values.length === 0) return 0;
    return Math.max(Math.floor(Math.min(...values) / 25) * 25, 0);
  };
  const color = (line: WpmLine): string => {
    const theme = getTheme();
    // the result chart's colours
    if (line === "wpm") return theme.main;
    if (line === "raw") return `${theme.main}99`;
    if (line === "burst") return theme.sub;
    return theme.error;
  };

  return (
    <div class="bg-bg-secondary flex shrink-0 flex-col gap-2 rounded-lg p-3">
      <div class="flex items-center justify-between gap-2">
        <Balloon
          class="cursor-help text-xs tracking-wider text-sub uppercase"
          text={formatTooltip({
            name: "Wpm over the test",
            description:
              "Speed at every typed character, against how many keys had been pressed. wpm counts like the result (a word left with a mistake counts for nothing), raw counts every character, burst is one point per word. Errors sit on the wpm line: a cross if it stayed, a triangle if it was deleted. Click a line's name to hide it. Follows the playhead.",
            realistic:
              "Humans usually climb early and their burst wanders. A bot with a fixed target tends to start at speed and hold a flat band.",
          })}
          position="up"
          length="xlarge"
          break
        >
          Wpm
        </Balloon>
        <div class="flex items-center gap-1">
          <Button
            variant="button"
            text={fromZero() ? "from 0" : "from lowest"}
            balloon={{
              text: fromZero()
                ? "Scale from the lowest wpm, raw or burst on show"
                : "Scale from 0",
            }}
            onClick={() => setFromZero(!fromZero())}
          />
        </div>
      </div>
      <div class="flex gap-3 font-mono text-xs">
        <For each={WPM_LINES}>
          {(line) => (
            <button
              type="button"
              class={cn(
                "flex items-center gap-1",
                hidden().has(line)
                  ? "text-sub line-through opacity-50"
                  : "text-sub",
              )}
              onClick={() => toggle(line)}
            >
              <div
                class="h-2 w-2 rounded-sm"
                style={{ "background-color": color(line) }}
              ></div>
              {line}
            </button>
          )}
        </For>
      </div>
      <Show
        when={series().raw.length > 0}
        fallback={
          <div
            class="flex items-center justify-center rounded bg-bg text-xs text-sub"
            style={{ height: `${WPM_HEIGHT}px` }}
          >
            No data
          </div>
        }
      >
        <div style={{ height: `${WPM_HEIGHT}px` }}>
          <ChartJs
            name="wpm"
            type="line"
            onChartInit={(instance) => setChart(instance)}
            data={{
              // drawn last on top: raw under wpm
              datasets: (["raw", "wpm", "burst", "errors"] as const)
                .filter((line) => !hidden().has(line))
                .map((line) => ({
                  label: line,
                  showLine: line !== "errors",
                  // lower draws on top: errors over the line they sit on
                  order: line === "errors" ? 0 : 1,
                  pointStyle:
                    line === "errors"
                      ? (context: { raw: unknown }) =>
                          (context.raw as ErrorPoint | undefined)?.corrected ===
                          true
                            ? "triangle"
                            : "crossRot"
                      : "circle",
                  data: series()[line],
                  borderColor: color(line),
                  backgroundColor: color(line),
                  borderWidth: 1.5,
                  pointRadius: line === "errors" ? 6 : 0,
                  pointHoverRadius: line === "errors" ? 8 : 3,
                  tension: 0,
                  fill: false,
                })),
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              animation: false,
              interaction: { mode: "nearest", axis: "x", intersect: false },
              scales: {
                x: {
                  type: "linear",
                  min: 0,
                  max: xMax(),
                  title: { display: true, text: "keypress" },
                  ticks: { maxTicksLimit: 12 },
                },
                y: {
                  type: "linear",
                  min: yMin(),
                  max: yMax(),
                  title: { display: true, text: "wpm" },
                  ticks: { maxTicksLimit: 6 },
                },
              },
              plugins: {
                legend: { display: false },
                tooltip: {
                  callbacks: {
                    title: (items) => {
                      const point = items[0]?.raw as ScatterPoint | undefined;
                      return point === undefined ? "" : `keypress ${point.x}`;
                    },
                    label: (item) => {
                      const y = (item.raw as ScatterPoint).y.toFixed(0);
                      return item.dataset.label === "errors"
                        ? `${(item.raw as ErrorPoint).corrected ? "corrected error" : "error"} at ${y} wpm`
                        : `${item.dataset.label}: ${y} wpm`;
                    },
                  },
                },
              },
            }}
          />
        </div>
      </Show>
    </div>
  );
}

const NGRAM_SORTS = ["common", "slowest", "fastest"] as const;
type NgramSort = (typeof NGRAM_SORTS)[number];
const NGRAM_ROWS = 25;
/** slowest / fastest only rank n-grams seen this often: one sample is noise */
const NGRAM_MIN_COUNT = 3;

function NgramPanel(props: { ctx: EventLog }): JSXElement {
  const [sort, setSort] = createSignal<NgramSort>("common");
  const bigrams = createMemo(() => getNgramTimings(props.ctx, 2));
  const trigrams = createMemo(() => getNgramTimings(props.ctx, 3));

  const rows = (timings: NgramTiming[]): NgramTiming[] => {
    if (sort() === "common") return timings.slice(0, NGRAM_ROWS);
    const sign = sort() === "slowest" ? -1 : 1;
    return timings
      .filter((t) => t.count >= NGRAM_MIN_COUNT)
      .sort((a, b) => sign * (a.medianMs - b.medianMs))
      .slice(0, NGRAM_ROWS);
  };

  return (
    <div class="bg-bg-secondary flex shrink-0 flex-col gap-2 rounded-lg p-3">
      <div class="flex items-center justify-between gap-2">
        <Balloon
          class="cursor-help text-xs tracking-wider text-sub uppercase"
          text={formatTooltip({
            name: "N-gram speed",
            description:
              "How long each 2 and 3 character sequence took from its first character to its last (median over repeats), and that as a typing speed. Only unbroken runs of correct characters count. Spaces are shown as ␣. Follows the playhead.",
          })}
          position="up"
          length="xlarge"
          break
        >
          N-gram speed
        </Balloon>
        <div class="flex items-center gap-1">
          <For each={NGRAM_SORTS}>
            {(option) => (
              <Button
                variant="button"
                text={option}
                active={sort() === option}
                balloon={{
                  text:
                    option === "common"
                      ? "Most frequent first"
                      : `${option === "slowest" ? "Slowest" : "Fastest"} median first, seen at least ${NGRAM_MIN_COUNT} times`,
                }}
                onClick={() => setSort(option)}
              />
            )}
          </For>
          <Button
            variant="text"
            fa={{ icon: getNgramOpen() ? "fa-chevron-up" : "fa-chevron-down" }}
            balloon={{ text: getNgramOpen() ? "Collapse" : "Expand" }}
            onClick={() => setNgramOpen(!getNgramOpen())}
          />
        </div>
      </div>
      <Show when={getNgramOpen()}>
        <div class="grid max-h-[50vh] grid-cols-1 gap-3 overflow-auto md:grid-cols-2">
          <NgramTable
            title={`bigrams (${bigrams().length})`}
            rows={rows(bigrams())}
          />
          <NgramTable
            title={`trigrams (${trigrams().length})`}
            rows={rows(trigrams())}
          />
        </div>
      </Show>
    </div>
  );
}

function NgramTable(props: { title: string; rows: NgramTiming[] }): JSXElement {
  return (
    <div class="flex flex-col gap-1">
      <div class="text-xs text-sub">{props.title}</div>
      <Show
        when={props.rows.length > 0}
        fallback={<div class="text-sm text-sub">not enough data</div>}
      >
        <table class="w-full font-mono text-sm">
          <thead class="text-sub">
            <tr>
              <th class="text-left font-normal">n-gram</th>
              <th class="text-right font-normal">count</th>
              <th class="text-right font-normal">median</th>
              <th class="text-right font-normal">wpm</th>
            </tr>
          </thead>
          <tbody>
            <For each={props.rows}>
              {(row) => (
                <tr>
                  <td class="whitespace-pre">
                    {visualizeWhitespace(row.ngram)}
                  </td>
                  <td class="text-right">{row.count}</td>
                  <td class="text-right">{row.medianMs.toFixed(0)}ms</td>
                  <td class="text-right">{row.wpm.toFixed(0)}</td>
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </Show>
    </div>
  );
}

function Stat(props: {
  label: string;
  value: string;
  balloon: TooltipInfo;
  /** outside the human range */
  bad?: boolean;
  /** not wrong, just not enough data to judge */
  warn?: boolean;
}): JSXElement {
  return (
    <Balloon
      class="flex cursor-help gap-1"
      text={formatTooltip(props.balloon)}
      position="up"
      length="xlarge"
      break
    >
      <span class="text-sub underline decoration-sub decoration-dotted underline-offset-2">
        {props.label}
      </span>
      <span
        class={cn(
          props.bad === true
            ? "text-error"
            : props.warn === true
              ? "text-main"
              : "text-text",
        )}
      >
        {props.value}
      </span>
    </Balloon>
  );
}

function DriftChart(props: {
  data: { eventTestMs: number; driftMs: number; label: string }[];
  minMs: number;
  maxMs: number;
}): JSXElement {
  const HEIGHT = 60;
  const range = (): number => Math.max(props.maxMs - props.minMs, 1);
  const xPct = (ms: number): number => ((ms - props.minMs) / range()) * 100;
  const yMaxAbs = (): number => {
    let max = 50;
    for (const p of props.data) {
      if (Math.abs(p.driftMs) > max) max = Math.abs(p.driftMs);
    }
    return Math.ceil(max);
  };
  const yPx = (drift: number): number =>
    HEIGHT / 2 - (drift / yMaxAbs()) * (HEIGHT / 2 - 4);

  return (
    <div class="bg-bg-secondary relative w-full overflow-hidden rounded">
      <div
        class="absolute top-0 right-0 px-1 font-mono text-xs text-sub"
        style={{ "line-height": "1" }}
      >
        +{yMaxAbs()}ms
      </div>
      <div
        class="absolute right-0 bottom-0 px-1 font-mono text-xs text-sub"
        style={{ "line-height": "1" }}
      >
        −{yMaxAbs()}ms
      </div>
      <div
        class="absolute left-1 px-1 font-mono text-xs text-sub"
        style={{ top: `${HEIGHT / 2 - 6}px`, "line-height": "1" }}
      >
        drift
      </div>
      <div class="relative w-full" style={{ height: `${HEIGHT}px` }}>
        <div
          class="absolute right-0 left-0 h-px bg-sub"
          style={{ top: `${HEIGHT / 2}px` }}
        ></div>
        <For each={props.data}>
          {(p) => (
            <div
              class="absolute rounded-full bg-main"
              title={`${p.label}: ${p.driftMs.toFixed(2)}ms @ test ${p.eventTestMs.toFixed(2)}ms`}
              style={{
                left: `calc(${xPct(p.eventTestMs)}% - 3px)`,
                top: `${yPx(p.driftMs) - 3}px`,
                width: "6px",
                height: "6px",
              }}
            ></div>
          )}
        </For>
      </div>
    </div>
  );
}
