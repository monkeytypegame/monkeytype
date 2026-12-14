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
  defineChart,
  dot,
  lineY,
  link,
  rect,
  ruleX,
  type ChartTooltipRow,
} from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { Chart } from "@tanstack/charts/solid";
import { tooltip } from "@tanstack/charts/tooltip";
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart as ChartJsChart,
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

import { Theme } from "../../../constants/themes";
import { getUseTanstackCharts } from "../../../dev/chart-parity";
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
import { accTriangles } from "../../charts/acc-triangles";
import { errorCross } from "../../charts/error-cross";
import { labelBadge } from "../../charts/label-badge";
import { Balloon } from "../../common/Balloon";
import { Button } from "../../common/Button";
import { ChartJs } from "../../common/ChartJs";
import { type KeyFlash, Keymap } from "../../common/keymap/Keymap";
import { getKeymapLookFromConfig } from "../test/keymap-look";
import { createLetters } from "../test/letters";

// this modal is lazy loaded on its own, so it cannot rely on whatever else
// happens to have registered these. register is idempotent
ChartJsChart.register(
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

const STAT_DEFINITIONS = {
  n: "Sample size. Shape estimates get noisy below roughly 100 values, so a short test is much weaker evidence than a long one.",
  percentiles:
    "The 10th, 50th (median) and 90th percentiles - the three markers drawn on the chart. The median is the typical value; the gap up to p90 is the tail.",
  mean: "Arithmetic average. Sits above the median when the data is right skewed, so a large mean-median gap is itself a sign of a long tail.",
  sd: "Standard deviation - absolute spread, in ms.",
  cv: "Coefficient of variation (sd/mean) - spread relative to speed. Careful: sd is dominated by pauses, so a generator with realistic pauses bolted onto unrealistically tight typing scores the same cv as a human. Trust the lo and hi halves over this.",
  spreadLow:
    "(p50-p10)/p50 - how wide the fast half of the body is, relative to the median. Built only from percentiles, so no pause can touch it, and relative so it compares across any typing speed. Kept separate from the slow half on purpose: a log that is generated for most of a test and typed for the rest has a normal looking total spread, because the real typing stretches the slow half while the generated part keeps this one pinched.",
  spreadHigh:
    "(p90-p50)/p50 - the same measure for the slow half. Mostly reflects how much the typist paused. Reading it against the fast half gives the asymmetry of the body, but that ratio is not worth thresholding: real tests land on both sides of 1 - a fast typist rolling keys measures 0.92 - and a real generator measured 1.24, so it points the wrong way.",
  acf1: "Lag-1 autocorrelation: does a slow keystroke tend to be followed by another slow one? Runs -1 to +1, computed on the logs so one long pause cannot dominate it. This is the only stat here that is not order invariant - shuffle the array and every other number on this row is unchanged while this one moves. Humans wander in runs: faster through a familiar word, slower through an awkward one, slower when tired. A generator drawing each gap fresh has no memory at all and sits at 0 by construction. The sigma figure is how far from zero that is under the independence null, whose standard error is exactly 1/sqrt(n) - so unlike every other threshold here, the generator side is exact arithmetic rather than fitted to a couple of samples.",
  runs: "Wald-Wolfowitz runs test: how many times the series crosses its own median, against how many times chance alone would. Reported as a z. Negative means fewer crossings than chance - the values clump into slow and fast patches, which is what momentum looks like. Zero means each value is independent of its neighbours. Like the autocorrelation the null here is exact, so the z is a real significance rather than a fitted threshold, and it catches clumping that lag-1 correlation can miss.",
  drift:
    "Median of the last third of the test divided by the median of the first third. People drift - warming up, tiring, settling into a rhythm - so a value sitting exactly on 1.00 means nothing changed across the whole test, which is what a generator is by construction. Above 1 means slowing down, below 1 means speeding up.",
  quantum:
    "The grid the values sit on, and how tightly, found by sweeping every period from 0.5ms to 30ms rather than testing a list of guesses. The number in brackets runs 0 to 1: under about 0.3 there is no grid and this reads as a dash, near 1 every value lands on one. Causes are both innocent and not - a 125Hz USB keyboard polls every 8ms, a display can align input to its refresh at 6.94ms or 16.67ms, and a setInterval bot lands on 10ms. Same periods either way.",
  distinct:
    "How many different values appear at all. Real timings come from subtracting two clock readings, so they are nearly all unique even after browser coarsening. A generator drawing from a small hardcoded pool gives a tiny count, and this catches it even when the pool sits on no regular grid.",
  bell: "How close the distribution is to a bell, as the correlation between the sorted values and the quantiles a normal would have put them at - a number for what the q-q chart below draws. 1.00 is exactly bell shaped. Spacing is measured on its logs, since gaps between keys are multiplicative and land near lognormal; hold times are measured as they are. This replaced excess kurtosis, which is a statement about tail weight rather than shape: a couple of surviving outliers sent one generated log to +119 while its body was a fixed interval, and real humans measured on both sides of zero, so there was no human direction left to flag.",
  skew: "Third moment - asymmetry. Driven largely by the pause tail, which is exactly why it works: a generator that never stops to think has nothing to make it positive.",
} as const;

// rough reference ranges, meant for eyeballing a trace in this viewer rather
// than as thresholds
const STAT_EXAMPLES: Record<
  MetricKind,
  Record<keyof typeof STAT_DEFINITIONS, string>
> = {
  spacing: {
    n: "A 60s test at 100wpm gives around 500 intervals, a 15s test around 125.",
    percentiles:
      "Human median is roughly 12000/wpm ms - about 120ms at 100wpm, 60ms at 200wpm. A fixed interval generator puts all three on the same number.",
    mean: "Human: noticeably above the median, since pauses pull it up. Generated: mean and median nearly identical.",
    sd: "Human: comparable to the median, often 50-150ms. Fixed interval: 0. Jitter generators usually land 10-40ms.",
    cv: "Human: roughly 0.4-0.8, but a tight generator with pauses added measures 1.37 against a human's 1.36 - indistinguishable.",
    spreadLow:
      "Human: 0.43 and 0.49 on real tests, 0.35 to 0.55 simulated. A generator typing too consistently measures 0.15, and a log that is 70% generated still only reaches 0.20 even though its total spread looks wider than a human's.",
    spreadHigh:
      "Human: 0.45 to 0.71 on real tests, and much higher for anyone who pauses a lot. Not flagged.",
    runs: "Expect a clearly negative z from a hand and about 0 from a generator. No real measurements yet.",
    drift:
      "Expect a hand to land some way off 1.00 in either direction over a full test. A generator sits on it.",
    acf1: "No real measurements yet - this is here to gather them. Expect a generator near 0. Our own cheat typer draws every gap independently, so it should sit at 0 too despite passing every other stat on this row.",
    quantum:
      "Vertical banding in the hold vs flight scatter is this showing up visually. Check whether keyDuration reports the same period: a quantised clock reaches every difference, so if only spacing is banded the cause sits in how keydowns are scheduled rather than in the clock.",
    distinct:
      "Human: hundreds - roughly 850 of 900 on a fine clock, and still about 120 on firefox's coarser 1ms. A pool based generator gives a dozen.",
    bell: "Measured on a labelled corpus rather than simulated. Human: 0.9417 to 0.9849 across five logs from 122 to 202wpm. Every generated log in that corpus came in below 0.9235, including one built to look human on purpose. The two ends do not overlap, which no other single stat here manages.",
    skew: "Human: strongly positive, often 2+ once pauses are included. Uniform or gaussian generator: about 0.",
  },
  duration: {
    n: "One value per keypress, minus any key that was never released.",
    percentiles:
      "Human hold times are roughly 60-120ms and vary far less with speed than spacing does. Synthetic traces often reuse one constant hold.",
    mean: "Human: close to the median, hold times have a much shorter tail than spacing. Generated: identical to the median.",
    sd: "Human: roughly 15-40ms. A constant hold gives 0.",
    cv: "Human: roughly 0.2-0.4. A constant hold gives ~0.",
    runs: "Same reading as for spacing. No real measurements yet.",
    drift:
      "Hold times drift with fatigue too, though probably less than spacing does.",
    acf1: "Hold times should carry momentum for the same reason spacing does - the same hand is speeding up and slowing down - but nobody has measured it. Gathering numbers.",
    quantum:
      "Worth comparing against the spacing reading. Both banded on the same period means the clock or timer is quantised globally; only spacing banded points at keydown scheduling - polling or frame alignment - instead.",
    distinct:
      "Hold times cover a narrower range than spacing, so expect fewer distinct values, but still well into the hundreds on a fine clock.",
    spreadLow:
      "Human: 0.23 and 0.36 on real tests. A generator holding every key for near enough the same time measures 0.12. Tighter margin than the spacing version, so treat a lone flag here as weaker evidence.",
    spreadHigh: "Human: 0.35 to 0.39 on real tests. Not flagged.",
    bell: "Human: 0.8627 to 0.9783 measured. Weaker than the spacing version and it points both ways - a generator drawing holds from a clean lognormal overshoots to 0.9952, straighter than any real hand, so a low reading here is evidence while a very high one is its own kind of odd.",
    skew: "Human: mildly positive. Symmetric generator: about 0.",
  },
};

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

function statBalloon(
  stat: keyof typeof STAT_DEFINITIONS,
  kind: MetricKind,
): string {
  return `${STAT_DEFINITIONS[stat]} ${STAT_EXAMPLES[kind][stat]}${flagNote(stat, kind)}`;
}

function flagNote(
  stat: keyof typeof STAT_DEFINITIONS,
  kind: MetricKind,
): string {
  const limits = SUSPICIOUS[kind];
  switch (stat) {
    case "cv":
      return ` Flagged red below ${limits.cv}.`;
    case "spreadLow":
      return ` Flagged red below ${limits.spreadLow}.`;
    case "spreadHigh":
      return " Not flagged. A short test with no pauses legitimately has very little upper half, and a generator that never stops to think is already caught by skew.";
    case "runs":
    case "drift":
      return " Not flagged. Gathering numbers first.";
    case "acf1":
      return " Not flagged. The generator side of this test is exact, but whether real typists reliably sit well above zero has not been measured yet - so it reports until there are numbers to set a threshold from.";
    case "quantum":
      return " Not flagged. A 125Hz USB keyboard polls every 8ms and a display can align input to its refresh, so legitimate hardware puts real typing on exactly the kind of grid a timer driven bot would - same period, opposite verdict. Reported so it can be read, not acted on.";
    case "distinct":
      return ` Flagged red below ${limits.distinct} distinct values.`;
    case "bell":
      return ` Flagged red below ${limits.bell}, set between the lowest human and the highest generated log measured so far. Five human logs is not many, and all of them come from a handful of machines - treat a lone flag here as a reason to look, not a verdict.`;
    case "skew":
      return ` Flagged red below ${limits.skew}.`;
    case "percentiles":
      return ` Flagged red when the median is under ${limits.median}ms.`;
    case "n":
      return ` Under ${MIN_SAMPLE_FOR_FLAGS} samples the shape stats are too noisy to accuse anyone with, so nothing is flagged and this number turns amber instead.`;
    default:
      return "";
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
        text="Recomputed from the whole log with the same code that builds the saved result, so it ignores the playhead."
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
          balloon="Mode and mode2 from the log context."
        />
        <Stat
          label="wpm"
          value={stats().wpm.toFixed(2)}
          balloon="Correct characters of fully correct words (plus spaces), per 5, per minute."
        />
        <Stat
          label="raw"
          value={stats().rawWpm.toFixed(2)}
          balloon="Every typed character - correct, incorrect and extra - per 5, per minute."
        />
        <Stat
          label="acc"
          value={`${stats().acc.toFixed(2)}%`}
          balloon="Correct inputs over all inputs, counting ones later deleted."
        />
        <Stat
          label="time"
          value={`${stats().testDuration.toFixed(2)}s`}
          balloon="Test duration."
        />
        <Stat
          label="chars"
          value={stats().charStats.join("/")}
          balloon="correct / incorrect / extra / missed"
        />
        <Stat
          label="consistency"
          value={`${stats().consistency}%`}
          balloon="Consistency of raw wpm per second (kogasa of the coefficient of variation)."
        />
        <Stat
          label="wpm cons"
          value={`${stats().wpmConsistency}%`}
          balloon="Consistency of the wpm chart."
        />
        <Stat
          label="key cons"
          value={`${stats().keyConsistency}%`}
          balloon="Consistency of key spacing, last gap dropped."
        />
        <Stat
          label="afk"
          value={`${stats().afkDuration}s`}
          balloon="Seconds with no keypresses."
        />
        <Stat
          label="first key"
          value={`${stats().startToFirstKey.toFixed(0)}ms`}
          balloon="Test start to first keypress."
        />
        <Stat
          label="last key"
          value={`${stats().lastKeyToEnd.toFixed(0)}ms`}
          balloon="Last keypress to test end."
        />
        <Stat
          label="overlap"
          value={`${stats().keyOverlap.toFixed(0)}ms`}
          balloon="Total time two or more keys were held at once."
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
          text="Hover any stat for what it measures and what human versus generated data looks like. Red means the value sits below the human range and is worth a look; amber on n means the sample is too small to flag anything. Every threshold is one sided - nothing above the human range is suspicious, a long tail is just someone thinking."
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
            balloon="Correlation between how long a key was held and the gap that followed it, on logs. The two arrays are index aligned - duration[i] and spacing[i] describe the same keypress - so one shared speed state in a hand should couple them. A generator drawing the two arrays from separate distributions sits at zero. Not flagged: the generator side is exact but nobody has measured the human side yet."
          />
          <Stat
            label="xcorr1"
            value={
              cross().lag1 === null
                ? "-"
                : `${(cross().lag1 as Significant).r.toFixed(2)} (${(cross().lag1 as Significant).sigmas.toFixed(1)}σ)`
            }
            balloon="The same correlation shifted by one key: the gap before a key against that key's hold. This is the part that is awkward to fake. Matching a single correlation is easy; being non zero at several lags at once needs the two series to actually come from one process rather than two."
          />
          <Stat
            label="overlap"
            value={
              cross().overlapRate === null
                ? "-"
                : `${((cross().overlapRate as number) * 100).toFixed(0)}%`
            }
            balloon="Share of keypresses still held when the next key went down - genuine rollover, derived from duration[i] > spacing[i]. Rollover is not optional at speed: gaps shrink as 12000/wpm while holds stay near 70ms, so most keystrokes must overlap at 200wpm and almost none at 60wpm. A fast result with no overlap describes a physically impossible hand."
          />
          <Stat
            label="ovl runs"
            value={
              cross().overlapRunsZ === null
                ? "-"
                : `${(cross().overlapRunsZ as number).toFixed(1)}σ`
            }
            balloon="Runs test on that overlap series. Rolling comes in bursts - through a familiar sequence you roll, elsewhere you do not - so the binary series should clump, giving a negative z. A generator whose holds and gaps are independent produces overlaps at random and sits near zero. Being binary this gets the exact runs test null for free."
          />
        </div>
        <div class="flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs">
          <span class="text-sub">words</span>
          <Stat
            label="in-word cv"
            value={words()?.inWordCv.toFixed(2) ?? "-"}
            balloon="Spread of the gaps between two letters of the same word, sd/mean, pauses over 2.5× the median left out. Read it against the two space ratios: a hand types the inside of a word as one chunk and slows at the boundary, so the boundary slowdown stands out of this spread. A generator drawing every gap from one distribution has no boundary. Not flagged."
          />
          <Stat
            label="→space"
            value={ratio(words()?.intoSpace)}
            balloon="Median gap from the last letter of a word into the space, over the in-word median. Above 1 means the typist slows down going into the space. Not flagged."
          />
          <Stat
            label="space→"
            value={ratio(words()?.outOfSpace)}
            balloon="Median gap from the space to the first letter of the next word, over the in-word median - the word onset, where the next word gets read and planned. Humans are usually slowest here. Not flagged."
          />
          <span class="text-sub">os tick</span>
          <Stat
            label="down"
            value={lock(tickDown())}
            balloon="Phase lock of the keydown timestamps to Windows' 15.625ms (64Hz) timer tick: how tightly the timestamps sit on one phase of that tick, 0 to 1, with the Rayleigh z (about 1 by chance, p ≈ e^-z). A bot sleeping between keys on Windows wakes on the scheduler tick, so its events share a phase however long each sleep was; a hand has no reason to. Unlike quantum, which looks at the gaps, this looks at the timestamps themselves. Not flagged."
          />
          <Stat
            label="up"
            value={lock(tickUp())}
            balloon="The same phase lock for keyup timestamps. A bot that schedules releases with the same sleep locks here too. Not flagged."
          />
        </div>
      </Show>
    </div>
  );
}

/** One bucket of the key timing histograms: the TanStack row. */
type DistributionRow = {
  /** bucket index: the x position (bucket i is centred on i) */
  index: number;
  /** bucket label on the x axis */
  label: string;
  count: number;
  /** keys up to and including this bucket */
  cumulative: number;
  total: number;
};

/**
 * The TanStack definition of the key timing histogram: one bar per bucket over
 * a linear x in bucket-index space (the Chart.js category scale's index space,
 * so the percentile rules can sit between buckets), a zero-based count y, and
 * the p10/p50/p90 rules with their badge labels. Pure: asserted in
 * __tests__/components/pages/event-log-viewer/EventLogViewerCharts.spec.tsx.
 */
function buildDistributionChartDefinition(
  rows: DistributionRow[],
  options: {
    theme: Theme;
    /** the x axis title (the bucket unit) */
    axisTitle: string;
    /** the bucket spec, for the tooltip's range labels */
    spec: BucketSpec;
    /** spacing buckets divide by the median */
    divisor: number;
    /** the median in ms, for the spacing tooltip line */
    medianMs: number | null;
    /** the percentile annotation lines, in bucket units */
    percentiles: { value: number; label: string; color: string }[];
  },
) {
  const { theme, axisTitle, spec, divisor, medianMs, percentiles } = options;

  const percentileRows = percentiles.map((it) => ({
    ...it,
    position: categoryPosition(spec, it.value / divisor),
  }));

  return defineChart({
    marks: [
      // the Chart.js bars fill their category (barPercentage/categoryPercentage
      // 1): rect spans the bucket exactly, inset 0 keeps them touching
      rect(rows, {
        x1: (it) => it.index - 0.5,
        x2: (it) => it.index + 0.5,
        y1: () => 0,
        y2: "count",
        inset: 0,
        fill: theme.main,
      }),
      percentileRows.length > 0
        ? decorative(
            ruleX(percentileRows, {
              x: (it) => it.position,
              stroke: (it) => it.color,
              strokeWidth: 1,
            }),
          )
        : null,
      percentileRows.length > 0
        ? decorative(
            labelBadge(percentileRows, {
              x: (it) => it.position,
              y: () => 0,
              text: (it) => it.label,
              anchor: "middle",
              fill: theme.sub,
              background: theme.bg,
              paddingX: 4,
              paddingY: 2,
              fontSize: 9,
            }),
          )
        : null,
    ].filter((it) => it !== null),
    scales: {
      x: {
        scale: scaleLinear().domain([-0.5, rows.length - 0.5]),
        grid: true,
        axis: {
          label: axisTitle,
          ticks: {
            values: rows.map((it) => it.index),
            format: (value) => String(rows[value as number]?.label ?? value),
          },
        },
      },
      y: {
        scale: scaleLinear,
        nice: true,
        grid: true,
        axis: { label: "count" },
      },
    },
    tooltip: {
      use: tooltip,
      content: (points): { title?: string; rows: ChartTooltipRow[] } => {
        const point = points[0];
        if (point === undefined) return { rows: [] };
        const it = point.datum;
        const pct = it.total > 0 ? (it.count / it.total) * 100 : 0;
        const cumulativePct =
          it.total > 0 ? (it.cumulative / it.total) * 100 : 0;
        const rows: ChartTooltipRow[] = [
          {
            label: `${it.count} of ${it.total} (${pct.toFixed(1)}%)`,
            value: "",
          },
          { label: `cumulative ${cumulativePct.toFixed(1)}%`, value: "" },
        ];
        if (spec.relativeToMedian && medianMs !== null) {
          rows.unshift({
            label: `median ${medianMs.toFixed(1)}ms, so ${bucketRangeMs(spec, it.index, divisor)}`,
            value: "",
          });
        }
        return { title: bucketRangeLabel(spec, it.index), rows };
      },
    },
  });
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

  // the TanStack rows: one per bucket, index space being the category space
  const histogramRows = createMemo<DistributionRow[]>(() => {
    const h = histogram();
    const labels = bucketLabels(spec());
    return h.bins.map((count, index) => ({
      index,
      label: labels[index] as string,
      count,
      cumulative: h.cumulative[index] as number,
      total: h.total,
    }));
  });

  const percentileRows = createMemo(() => {
    const s = stats();
    if (s === null) return [];
    const theme = getTheme();
    return [
      { value: s.p10, label: "p10", color: theme.sub },
      { value: s.p50, label: "p50", color: theme.text },
      { value: s.p90, label: "p90", color: theme.sub },
    ];
  });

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
              <Show
                when={getUseTanstackCharts()}
                fallback={
                  // Stepping stone: replaced by the TanStack implementation; removed in S12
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
                              const cumulative =
                                h.cumulative[item.dataIndex] ?? 0;
                              const pct =
                                h.total > 0 ? (count / h.total) * 100 : 0;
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
                }
              >
                <Chart
                  definition={buildDistributionChartDefinition(
                    histogramRows(),
                    {
                      theme: getTheme(),
                      axisTitle: spec().axisTitle,
                      spec: spec(),
                      divisor: divisor(),
                      medianMs: s()?.p50 ?? null,
                      percentiles: percentileRows(),
                    },
                  )}
                  ariaLabel={`${props.label} distribution`}
                  height={HISTOGRAM_HEIGHT}
                  initialWidth={640}
                />
              </Show>
            </div>
            <div class="flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs">
              <Stat
                label="n"
                value={String(s().n)}
                balloon={statBalloon("n", props.kind)}
                warn={s().n < MIN_SAMPLE_FOR_FLAGS}
              />
              <Stat
                label="p10/50/90"
                value={`${s().p10.toFixed(1)}/${s().p50.toFixed(1)}/${s().p90.toFixed(1)}ms`}
                balloon={statBalloon("percentiles", props.kind)}
                bad={isLow(s().p50, limits().median)}
              />
              <Stat
                label="max"
                value={`${s().max.toFixed(0)}ms`}
                balloon="Largest value in the sample. The last bucket is open ended, so this is the only place an extreme outlier shows up - a long pause, or a key that was held down while the typist did something else."
              />
              <Stat
                label="mean"
                value={`${s().mean.toFixed(1)}ms`}
                balloon={statBalloon("mean", props.kind)}
              />
              <Stat
                label="sd"
                value={`${s().sd.toFixed(1)}ms`}
                balloon={statBalloon("sd", props.kind)}
              />
              <Stat
                label="cv"
                value={s().cv.toFixed(2)}
                balloon={statBalloon("cv", props.kind)}
                bad={isLow(s().cv, limits().cv)}
              />
              <Stat
                label="iqr"
                value={s().iqrRelative?.toFixed(2) ?? "-"}
                balloon="(p75-p25)/p50 - the middle half's width relative to the median. The robust partner of cv: built from percentiles, so pauses can't inflate it. Not flagged."
              />
              <Stat
                label="max/med"
                value={
                  s().maxOverMedian === null
                    ? "-"
                    : `${(s().maxOverMedian as number).toFixed(1)}×`
                }
                balloon="Longest value over the median. Real hands pause and hesitate somewhere in a test, so the longest gap is many medians long; a generator that never stops keeps this small. Not flagged."
              />
              <Stat
                label="lo"
                value={s().spreadLow?.toFixed(2) ?? "-"}
                balloon={statBalloon("spreadLow", props.kind)}
                bad={isLow(s().spreadLow, limits().spreadLow)}
              />
              <Stat
                label="hi"
                value={s().spreadHigh?.toFixed(2) ?? "-"}
                balloon={statBalloon("spreadHigh", props.kind)}
              />
              <Stat
                label="tail lo"
                value={s().tailLow?.toFixed(2) ?? "-"}
                balloon="(p10-p1)/p50 - how far the fastest tenth trails below the body, relative to the median. Hands tail off gradually; a generator drawing from a fixed range stops at a hard floor and reads near 0. p1 rather than the minimum, so one stray key can't set the edge. Labelled logs: humans 0.23 to 0.39 (spacing and holds alike), two release-on-press generators 0.02 and 0.03 on spacing. Not flagged yet - gathering numbers."
              />
              <Stat
                label="tail hi"
                value={s().tailHigh?.toFixed(2) ?? "-"}
                balloon="(p99-p90)/p50 - the same for the slowest tenth: how far it trails above the body. A generator with a hard ceiling reads near 0; hands hesitate, so the slow tail is usually long. p99 rather than the maximum, so one long pause can't hide a ceiling. Labelled logs: humans 0.31 to 1.67, no generator with a ceiling yet. Not flagged."
              />
              <Stat
                label="acf1"
                value={
                  s().autocorrelation === null
                    ? "-"
                    : `${(s().autocorrelation as { r: number; sigmas: number }).r.toFixed(2)} (${(s().autocorrelation as { r: number; sigmas: number }).sigmas.toFixed(1)}σ)`
                }
                balloon={statBalloon("acf1", props.kind)}
              />
              <Stat
                label="runs"
                value={
                  s().runsZ === null
                    ? "-"
                    : `${(s().runsZ as number).toFixed(1)}σ`
                }
                balloon={statBalloon("runs", props.kind)}
              />
              <Stat
                label="drift"
                value={s().drift?.toFixed(2) ?? "-"}
                balloon={statBalloon("drift", props.kind)}
              />
              <Stat
                label="quantum"
                value={
                  s().quantum === null
                    ? "-"
                    : `${(s().quantum as NonNullable<QuantumFit>).periodMs.toFixed(2)}ms (${(s().quantum as NonNullable<QuantumFit>).strength.toFixed(2)})`
                }
                balloon={statBalloon("quantum", props.kind)}
              />
              <Stat
                label="distinct"
                value={String(s().distinctCount)}
                balloon={statBalloon("distinct", props.kind)}
                bad={isLow(s().distinctCount, limits().distinct)}
              />
              <Stat
                label="bell"
                value={bell()?.toFixed(3) ?? "-"}
                balloon={statBalloon("bell", props.kind)}
                bad={isLow(bell(), limits().bell)}
              />
              <Stat
                label="skew"
                value={s().skew.toFixed(2)}
                balloon={statBalloon("skew", props.kind)}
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
          text="Scatter views of the same key timing. These read as shape rather than numbers - they get useful around 500 keystrokes (a 60s test) and are only suggestive on a short one."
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
            balloon="Each gap against the one after it. Human typing is autocorrelated - slow keys follow slow keys - so the cloud tilts along the diagonal. An independent random generator gives a round featureless blob, and a timer driven one gives a visible grid of dots because both axes only take discrete values."
            points={lagPoints()}
            xTitle="spacing i (ms)"
            yTitle="spacing i+1 (ms)"
            xMax={spacingUpper()}
            yMax={spacingUpper()}
          />
          <ScatterChart
            title="2. spacing over time"
            balloon="Every gap in order. Humans drift - warming up, tiring, pausing - so the band wanders and throws isolated spikes. A bot draws a flat ribbon of constant thickness, and a timer driven one shows horizontal striping where values land on discrete levels."
            points={indexPoints()}
            xTitle="keystroke"
            yTitle="spacing (ms)"
            yMax={percentileOf(allSpacing(), 0.98)}
          />
          <ScatterChart
            title="3. hold vs flight"
            balloon="How long each key was held against the gap that followed it. Points above the dashed line are genuine rollover - the next key went down before this one came up - which is where keyOverlap comes from. Fast typists live above the line. A constant hold generator draws a flat horizontal band."
            points={holdFlightPoints()}
            xTitle="spacing to next key (ms)"
            yTitle="hold (ms)"
            xMax={spacingUpper()}
            yMax={durationUpper()}
            identityLine
          />
          <ScatterChart
            title="4. hold per key"
            balloon="One column of hold times per physical key, in keyboard order, for keys pressed at least 3 times. Humans show real structure - home row tighter and faster than the outer keys. A generator makes every column statistically identical, which is hard to fake without a per key model."
            points={holdPerKey().points}
            xTitle="key"
            yTitle="hold (ms)"
            yMax={durationUpper()}
            xTickLabels={holdPerKey().labels}
          />
          <ScatterChart
            title={`5. Q-Q vs lognormal${lognormalFit().sigma === null ? "" : ` (σ ${(lognormalFit().sigma as number).toFixed(2)})`}`}
            balloon="Observed spacing against what a lognormal with the same log mean and log spread predicts. Sigma in the title is the spread of that fit, on a log scale - human key spacing runs about 0.3 to 0.7. A straight line along the dashed diagonal means the fit describes the data; systematic curves away from it show exactly where the shape departs, and a step means two different mechanisms are mixed together."
            points={lognormalFit().points}
            xTitle="lognormal quantile (ms)"
            yTitle="observed (ms)"
            xMax={percentileOf(allSpacing(), 0.98)}
            yMax={percentileOf(allSpacing(), 0.98)}
            identityLine
          />
          <ScatterChart
            title="6. spacing by char position"
            balloon="Time to type each character against its position in the word. Humans show a clear spike at position 0 - word initiation costs real time - decaying across the word. A per character loop knows nothing about word boundaries, so it draws a flat band."
            points={charPositionPoints()}
            xTitle="char index in word"
            yTitle="spacing (ms)"
            yMax={percentileOf(allSpacing(), 0.98)}
          />
          <ScatterChart
            title="7. spacing per key"
            balloon="One column of gaps per physical key, in keyboard order, for keys pressed at least 3 times. This is the gap that follows each key, so it reads as how long that key takes to move away from rather than how long it is held. Expect far more structure than the hold version: the cost depends on what comes next, so a key reached by an awkward same hand digraph sits high while one that alternates hands sits low. A generator draws every gap from one distribution regardless of which key it just pressed, making every column the same."
            points={spacingPerKey().points}
            xTitle="key"
            yTitle="spacing to next key (ms)"
            yMax={spacingUpper()}
            xTickLabels={spacingPerKey().labels}
          />
          <NearZeroHistogram
            title="8. release vs next press"
            balloon={`When each key came up relative to the next keypress: hold minus gap to the next key, in ${NEAR_ZERO_STEP_MS}ms bins. Left of 0 the key was released before the next press, right of 0 it was still held (rollover). The first and last bars also count everything further out, so they show how many releases sit well clear of the next press. A human's releases land anywhere, so the bars run smoothly across 0 with both sides filled. A bot that times releases against presses piles up on one side and leaves the other empty - a spike just left of 0 is the release on next press tool, a band left of 0 with nothing right of it is the same trick with a random lead. A coarse clock (frame batching, firefox's whole ms) gives regular spikes on both sides, which is the clock, not the typist.`}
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
            balloon={`Time between neighbouring key events of different types, whatever the keys, below ${KEY_EVENT_INTERVAL_RANGE_MS}ms in ${NEAR_ZERO_STEP_MS}ms bins. press → release is a key coming up right after some key went down, release → press the other way round. At speed a human has plenty of both near 0. A tool that keeps releases away from presses leaves press → release empty for the first few ms while release → press piles up there.`}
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

/**
 * The TanStack definition of the timing scatter: dots over linear x/y scales
 * pinned from zero, the optional identity diagonal as a link, and the
 * categorical x tick labels when the chart plots one column per key. Pure:
 * asserted in __tests__/components/pages/event-log-viewer/EventLogViewerCharts.spec.tsx.
 */
function buildScatterChartDefinition(
  points: ScatterPoint[],
  options: {
    theme: Theme;
    xTitle: string;
    yTitle: string;
    xMax: number | undefined;
    yMax: number | undefined;
    xTickLabels: string[] | undefined;
    identityLine: boolean;
  },
) {
  const { theme, xTitle, yTitle, xMax, yMax, xTickLabels, identityLine } =
    options;
  // the Chart.js half pins both scales from 0 and takes the ceiling from the
  // props, falling back to the data
  const xLimit = xMax ?? Math.max(0, ...points.map((it) => it.x));
  const yLimit = yMax ?? Math.max(0, ...points.map((it) => it.y));
  const identityLimit = Math.min(xMax ?? Infinity, yMax ?? Infinity);

  return defineChart({
    marks: [
      dot(points, { x: "x", y: "y", r: 1.5, fill: theme.main }),
      identityLine && Number.isFinite(identityLimit)
        ? decorative(
            link([{ x1: 0, y1: 0, x2: identityLimit, y2: identityLimit }], {
              x1: "x1",
              y1: "y1",
              x2: "x2",
              y2: "y2",
              stroke: theme.sub,
              strokeWidth: 1,
              strokeDasharray: "4 4",
            }),
          )
        : null,
    ].filter((it) => it !== null),
    scales: {
      x: {
        scale: scaleLinear().domain([0, xLimit]),
        axis: {
          label: xTitle,
          ticks:
            xTickLabels === undefined
              ? undefined
              : {
                  values: xTickLabels.map((_, index) => index),
                  format: (value: number) =>
                    xTickLabels[value] ?? String(value),
                },
          tickLabels:
            xTickLabels === undefined ? undefined : { rotate: 90, fontSize: 8 },
        },
      },
      y: {
        scale: scaleLinear().domain([0, yLimit]),
        axis: { label: yTitle },
      },
    },
    tooltip: {
      use: tooltip,
      content: (points): { title?: string; rows: ChartTooltipRow[] } => {
        const point = points[0];
        if (point === undefined) return { rows: [] };
        const it = point.datum;
        const x =
          xTickLabels !== undefined
            ? (xTickLabels[Math.round(it.x)] ?? "")
            : it.x.toFixed(1);
        return {
          rows: [
            {
              label: `${xTitle}: ${x}, ${yTitle}: ${it.y.toFixed(1)}`,
              value: "",
            },
          ],
        };
      },
    },
  });
}

function ScatterChart(props: {
  title: string;
  balloon: string;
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
        text={props.balloon}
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
          <Show
            when={getUseTanstackCharts()}
            fallback={
              // Stepping stone: replaced by the TanStack implementation; removed in S12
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
                                props.xTickLabels?.[
                                  Math.round(Number(value))
                                ] ?? "",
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
            }
          >
            <Chart
              definition={buildScatterChartDefinition(props.points, {
                theme: getTheme(),
                xTitle: props.xTitle,
                yTitle: props.yTitle,
                xMax: props.xMax,
                yMax: props.yMax,
                xTickLabels: props.xTickLabels,
                identityLine: props.identityLine === true,
              })}
              ariaLabel={props.title}
              height={SCATTER_HEIGHT}
              initialWidth={640}
            />
          </Show>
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
/** One bin of the near-zero histograms: the TanStack row. */
type NearZeroRow = {
  /** bin index: the x position (bin i is centred on i) */
  index: number;
  /** bin start, ms */
  start: number;
  /** series name */
  series: string;
  /** series order: the side-by-side offset */
  seriesIndex: number;
  count: number;
  /** series paint */
  color: string;
};

/**
 * The TanStack definition of the near-zero histograms: one bar per bin per
 * series over a linear x in bin-index space (the Chart.js category scale's
 * index space, so the zero rule can sit on a bin edge), whole-count y, and the
 * optional zero rule. Pure: asserted in
 * __tests__/components/pages/event-log-viewer/EventLogViewerCharts.spec.tsx.
 */
function buildNearZeroHistogramDefinition(
  rows: NearZeroRow[],
  options: {
    xTitle: string;
    /** bin start values, in ms */
    starts: number[];
    /** the first and last bars also hold everything beyond them */
    openEnds: boolean;
    /** mark 0 with a line */
    zeroLine: boolean;
  },
) {
  const { xTitle, starts, openEnds, zeroLine } = options;

  // one mark per series: rect's fill is per mark, and the series sit side by
  // side inside a bin (the Chart.js categoryPercentage 0.9)
  const seriesCount = Math.max(1, ...rows.map((it) => it.seriesIndex + 1));
  const groupWidth = seriesCount > 1 ? 0.9 : 1;
  const barWidth = groupWidth / seriesCount;

  const bySeries = new Map<number, NearZeroRow[]>();
  for (const row of rows) {
    const list = bySeries.get(row.seriesIndex) ?? [];
    list.push(row);
    bySeries.set(row.seriesIndex, list);
  }

  const barRows = [...bySeries.entries()].map(([seriesIndex, seriesRows]) =>
    rect(seriesRows, {
      x1: (it) => it.index - groupWidth / 2 + seriesIndex * barWidth,
      x2: (it) => it.index - groupWidth / 2 + (seriesIndex + 1) * barWidth,
      y1: () => 0,
      y2: "count",
      inset: 0,
      fill: seriesRows[0]?.color ?? "",
    }),
  );

  // a label every 5 ms, plus the open ends when they hold the outliers
  const tickValues = starts
    .map((start, index) => ({ start, index }))
    .filter(({ start, index }) => {
      if (openEnds) {
        if (index === 0) return true;
        if (index === starts.length - 1) return true;
      }
      return start % 5 === 0;
    })
    .map(({ index }) => index);

  const zeroIndex = zeroLine ? starts.indexOf(0) : -1;

  return defineChart({
    marks: [
      ...barRows,
      zeroIndex !== -1
        ? decorative(
            ruleX([{ position: zeroIndex - 0.5 }], {
              x: (it) => it.position,
              stroke: getTheme().sub,
              strokeWidth: 1,
              strokeDasharray: "4 4",
            }),
          )
        : null,
    ].filter((it) => it !== null),
    scales: {
      x: {
        scale: scaleLinear().domain([-0.5, starts.length - 0.5]),
        grid: true,
        axis: {
          label: xTitle,
          ticks: {
            values: tickValues,
            format: (value: number) => {
              const index = value;
              const start = starts[index];
              if (start === undefined) return String(value);
              if (openEnds) {
                if (index === 0) return `≤${start}`;
                if (index === starts.length - 1) {
                  return `${start + NEAR_ZERO_STEP_MS}+`;
                }
              }
              return String(start);
            },
          },
        },
      },
      y: {
        scale: scaleLinear,
        nice: true,
        grid: true,
        axis: { label: "count" },
      },
    },
    tooltip: {
      use: tooltip,
      content: (points): { title?: string; rows: ChartTooltipRow[] } => {
        const point = points[0];
        if (point === undefined) return { rows: [] };
        const it = point.datum;
        const end = it.start + NEAR_ZERO_STEP_MS;
        let title = `${it.start} to ${end}ms`;
        if (openEnds) {
          if (it.index === 0) {
            title = `below ${end}ms`;
          } else if (it.index === starts.length - 1) {
            title = `${it.start}ms and above`;
          }
        }
        return {
          title,
          rows: [{ label: `${it.series}: ${it.count}`, value: "" }],
        };
      },
    },
  });
}

function NearZeroHistogram(props: {
  title: string;
  balloon: string;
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

  // the TanStack rows: one per bin per series, bin index being the category
  // index space
  const nearZeroRows = createMemo<NearZeroRow[]>(() =>
    props.series.flatMap((series, seriesIndex) =>
      series.counts.map((count, index) => ({
        index,
        start: props.starts[index] as number,
        series: series.label,
        seriesIndex,
        count,
        color: series.color,
      })),
    ),
  );

  return (
    <div class="flex flex-col gap-1">
      <div class="flex items-center justify-between gap-2">
        <Balloon
          class="cursor-help font-mono text-xs text-text underline decoration-sub decoration-dotted underline-offset-2"
          text={props.balloon}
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
          <Show
            when={getUseTanstackCharts()}
            fallback={
              // Stepping stone: replaced by the TanStack implementation; removed in S12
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
            }
          >
            <Chart
              definition={buildNearZeroHistogramDefinition(nearZeroRows(), {
                xTitle: props.xTitle,
                starts: props.starts,
                openEnds: props.openEnds === true,
                zeroLine: props.zeroLine === true,
              })}
              ariaLabel={props.title}
              height={SCATTER_HEIGHT}
              initialWidth={640}
            />
          </Show>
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
export type WpmLine = (typeof WPM_LINES)[number];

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

/**
 * The TanStack definition of the wpm chart: the wpm/raw/burst lines over a
 * linear keypress x and wpm y, the errors as the Chart.js point styles
 * (crossRot when they stayed, triangle when they were deleted) via the shared
 * error-cross and acc-triangle marks. Pure: asserted in
 * __tests__/components/pages/event-log-viewer/EventLogViewerCharts.spec.tsx.
 */
function buildWpmChartDefinition(
  points: {
    wpm: ScatterPoint[];
    raw: ScatterPoint[];
    burst: ScatterPoint[];
    errors: ErrorPoint[];
  },
  options: {
    theme: Theme;
    xMax: number;
    yMin: number;
    yMax: number;
    hidden: ReadonlySet<WpmLine>;
  },
) {
  const { theme, xMax, yMin, yMax, hidden } = options;

  const line = (id: string, rows: ScatterPoint[], stroke: string) =>
    lineY(rows, {
      id,
      x: "x",
      y: "y",
      stroke,
      strokeWidth: 1.5,
    });

  const errorPoints = hidden.has("errors") ? [] : points.errors;
  const stayed = errorPoints.filter((it) => !it.corrected);
  const deleted = errorPoints.filter((it) => it.corrected);

  return defineChart({
    marks: [
      hidden.has("raw") ? null : line("raw", points.raw, `${theme.main}99`),
      hidden.has("wpm") ? null : line("wpm", points.wpm, theme.main),
      hidden.has("burst") ? null : line("burst", points.burst, theme.sub),
      stayed.length > 0
        ? errorCross(stayed, {
            x: "x",
            y: "y",
            color: theme.error,
            size: 6,
            strokeWidth: 2,
          })
        : null,
      deleted.length > 0
        ? accTriangles(deleted, {
            x: "x",
            y: "y",
            color: theme.error,
            size: 6,
          })
        : null,
    ].filter((it) => it !== null),
    scales: {
      x: {
        scale: scaleLinear().domain([0, xMax]),
        grid: true,
        axis: { label: "keypress" },
      },
      y: {
        scale: scaleLinear().domain([yMin, yMax]),
        grid: true,
        axis: { label: "wpm" },
      },
    },
    focus: "nearest-x",
    tooltip: {
      use: tooltip,
      content: (points): { title?: string; rows: ChartTooltipRow[] } => {
        const point = points[0];
        if (point === undefined) return { rows: [] };
        const it = point.datum;
        const y = it.y.toFixed(0);
        // the error points carry a `corrected` flag the lines don't, which is
        // what tells the two apart (the Chart.js half uses the dataset label)
        const label =
          "corrected" in it
            ? `${it.corrected ? "corrected error" : "error"} at ${y} wpm`
            : `${point.groupLabel}: ${y} wpm`;
        return {
          title: `keypress ${it.x}`,
          rows: [{ label, value: "" }],
        };
      },
    },
  });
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
  const [chart, setChart] = createSignal<ChartJsChart<"line"> | undefined>();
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
          text="Speed at every typed character over the whole test, against how many keys had been pressed, like the result graph: wpm (counted like the result: a word left with a mistake in it counts for nothing) and raw (every character) since the start, burst one point per word from the previous space to this one, and errors on the wpm line at every incorrect character - a cross if it stayed, a triangle if it was deleted. Backspaces and modifiers count as time, not characters. Click a line's name to hide it. Humans warm up, so wpm and raw usually climb early and burst wanders; a generator with a fixed target tends to start at speed and hold a flat band. Follows the playhead."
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
          <Show
            when={getUseTanstackCharts()}
            fallback={
              // Stepping stone: replaced by the TanStack implementation; removed in S12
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
                              (context.raw as ErrorPoint | undefined)
                                ?.corrected === true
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
                          const point = items[0]?.raw as
                            | ScatterPoint
                            | undefined;
                          return point === undefined
                            ? ""
                            : `keypress ${point.x}`;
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
            }
          >
            <Chart
              definition={buildWpmChartDefinition(series(), {
                theme: getTheme(),
                xMax: xMax(),
                yMin: yMin(),
                yMax: yMax(),
                hidden: hidden(),
              })}
              ariaLabel="Wpm over the test"
              height={WPM_HEIGHT}
              initialWidth={640}
            />
          </Show>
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
          text="How long each 2 and 3 character sequence took, from its first character to its last (median over repeats), and that as a typing speed. Only unbroken runs of correct typed characters count, so corrected typos don't show up as slow sequences. Spaces are shown as ␣. Follows the playhead."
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
  balloon: string;
  /** outside the human range */
  bad?: boolean;
  /** not wrong, just not enough data to judge */
  warn?: boolean;
}): JSXElement {
  return (
    <Balloon
      class="flex cursor-help gap-1"
      text={props.balloon}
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

export const __testing = {
  buildDistributionChartDefinition,
  buildScatterChartDefinition,
  buildNearZeroHistogramDefinition,
  buildWpmChartDefinition,
};
