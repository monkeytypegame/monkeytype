import type { KeyEventV1_1, RawLogV1_1 } from "../src/types";

export function makeTestLog(overrides: Partial<RawLogV1_1> = {}): RawLogV1_1 {
  return {
    v: "1.1",
    logId: "01JDM8Z6N3K8Q7M4W2P9V1X0AB",
    resultId: "6b0bb5c2c84887812381d504",
    aborted: false,
    startedAt: Date.UTC(2026, 10, 30, 12, 0, 0), // 2026-W49
    appVersion: "26.43.0",
    clock: "event.timeStamp",
    previewMs: 320.5,
    platform: "mac",
    settings: {
      stopOnError: "off",
      blindMode: false,
      lazyMode: false,
      emulatedLayout: null,
      source: "free",
    },
    goal: {
      id: "goal_words10_pb",
      mode: "words",
      mode2: 10,
      language: "english",
      layout: "qwerty",
      targetWpm: 240,
      kind: "peak",
    },
    target: "the end",
    events: [
      { t: 0, d: 62.1, code: "KeyT", key: "t" },
      { t: 48.3, d: 55.4, code: "KeyH", key: "h" },
      { t: 91.7, d: 70.8, code: "KeyE", key: "e" },
      { t: 140.2, d: 58.0, code: "Space", key: " " },
      { t: 186.9, d: 49.6, code: "KeyE", key: "e" },
      { t: 231.4, d: 66.3, code: "KeyN", key: "n" },
      { t: 279.0, d: null, code: "KeyD", key: "d" },
    ],
    ...overrides,
  };
}

export function charCodeFor(ch: string): string {
  if (ch === " ") return "Space";
  if (/^[a-zA-Z]$/.test(ch)) return `Key${ch.toUpperCase()}`;
  return `Key_${ch}`;
}

export function typeEvents(
  chars: string,
  stepMs: number,
  holdMs: number | null = 65,
  startTime = 0,
): KeyEventV1_1[] {
  const events: KeyEventV1_1[] = [];
  let t = startTime;
  for (const ch of chars) {
    events.push({
      t: Math.round(t * 10) / 10,
      d: holdMs,
      code: charCodeFor(ch),
      key: ch,
    });
    t += stepMs;
  }
  return events;
}
