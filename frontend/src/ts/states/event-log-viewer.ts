import { createSignal } from "solid-js";

import {
  type EventLog,
  EventLogSchema,
  type TestEventType,
} from "@monkeytype/schemas/event-log";
import {
  compressEventLog,
  decompressEventLog,
  isCompressedEventLog,
} from "@monkeytype/event-log/compress";

/**
 * State for the dev event log viewer, deliberately kept outside the component.
 * The page gets edited constantly while working on it and vite hot reload
 * remounts the component on every save - holding the loaded log out here means
 * a save no longer throws away whatever was being inspected. This module is
 * only re-executed if this file itself changes.
 */

export const EVENT_TYPES: TestEventType[] = [
  "input",
  "keydown",
  "keyup",
  "timer",
  "composition",
];

export type Stage = "input" | "preview";
export type SyncKind = "start" | "end";
export type Mark = { id: string; videoMs: number; sync?: SyncKind };

export const [getStage, setStage] = createSignal<Stage>("input");
export const [getRaw, setRaw] = createSignal("");
export const [getEventLog, setEventLogSignal] = createSignal<EventLog | null>(
  null,
);
export const [getError, setError] = createSignal<string | null>(null);

export const [getCurrentMs, setCurrentMs] = createSignal(0);
export const [getVisibleTypes, setVisibleTypes] = createSignal<
  Set<TestEventType>
>(new Set(EVENT_TYPES));
export const [getTimelineZoom, setTimelineZoom] = createSignal(1);

export const [getMarks, setMarks] = createSignal<Mark[]>([]);
export const [getEventToMark, setEventToMark] = createSignal<
  Record<number, string>
>({});
export const [getSyncEnabled, setSyncEnabled] = createSignal(false);

export const [getVideoUrl, setVideoUrlSignal] = createSignal<string | null>(
  null,
);

export const [getDistributionOpen, setDistributionOpen] = createSignal(true);
export const [getScatterOpen, setScatterOpen] = createSignal(true);
export const [getNgramOpen, setNgramOpen] = createSignal(true);

let markSerial = 0;
export function nextMarkId(): string {
  return `mark-${++markSerial}`;
}

export function getEventLogMaxMs(log: EventLog): number {
  return Math.ceil(
    log.events.reduce(
      (max, event) => (event.testMs > max ? event.testMs : max),
      0,
    ),
  );
}

export function setEventLog(log: EventLog): void {
  setEventLogSignal(log);
  setCurrentMs(getEventLogMaxMs(log));
}

/**
 * A compressed event log, a plain `EventLog` as JSON, or a compressed log as
 * a mongo shell prints it: `BinData(0, 'MTEVENTLOG//…')` or
 * `Binary.createFromBase64('MTEVENTLOG//…', 0)`. The backend stores the
 * compressed string base64-decoded, so the shell's base64 is the string itself.
 */
export async function parseEventLogInput(raw: string): Promise<EventLog> {
  const trimmed = raw.trim();
  const quoted = /^[\w.]+\([^'"]*['"]([^'"]+)['"][^)]*\)$/.exec(trimmed)?.[1];
  const unwrapped = quoted?.replace(/\s/g, "") ?? trimmed;
  if (isCompressedEventLog(unwrapped)) {
    return decompressEventLog(unwrapped);
  }
  return EventLogSchema.parse(JSON.parse(trimmed));
}

/** Opens `log` in the viewer's preview, as its "Load latest data" does. */
export function showEventLogInViewer(log: EventLog): void {
  setEventLog(log);
  void compressEventLog(log).then(setRaw);
  setError(null);
  setStage("preview");
}

/**
 * Owns the object url rather than the component, so it survives a hot reload.
 * Only revoked when it is replaced or cleared.
 */
export function setVideoFile(file: File | null): void {
  const previous = getVideoUrl();
  if (previous !== null) URL.revokeObjectURL(previous);
  setVideoUrlSignal(file === null ? null : URL.createObjectURL(file));
}

export function resetEventLogViewer(): void {
  setStage("input");
  setRaw("");
  setEventLogSignal(null);
  setError(null);
  setCurrentMs(0);
  setVisibleTypes(new Set(EVENT_TYPES));
  setTimelineZoom(1);
  setMarks([]);
  setEventToMark({});
  setSyncEnabled(false);
  setVideoFile(null);
}
