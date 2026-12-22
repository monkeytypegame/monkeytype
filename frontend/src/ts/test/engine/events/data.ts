import { getTestSettings } from "../test-settings";
import {
  CompositionTestEventData,
  EventLog,
  InputEventData,
  KeydownEventData,
  KeyupEventData,
  TestEventData,
  TestEventNoMs,
  TestEventType,
  TimerEventData,
  EVENT_LOG_VERSION,
} from "@monkeytype/schemas/event-log";
import {
  CompositionTestEvent,
  InputEvent,
  KeydownEvent,
  KeyupEvent,
  TestEvent,
  TimerEvent,
} from "./types";
import {
  getEventsForWord,
  getInputFromDom,
} from "@monkeytype/event-log/helpers";
import { recordEventForCache, resetLiveCache } from "./live-cache";
import type { Keycode } from "@monkeytype/schemas/keys";
import { isSafeNumber, mean, roundTo2 } from "@monkeytype/util/numbers";
import * as TestWords from "../test-words";
import { getMode2 } from "../../../utils/misc";
import { getCurrentQuote } from "../../../states/test";
import {
  getActiveWordIndex,
  getKoreanStatus,
  getTestEnd,
  scheduleLiveStatsFlush,
} from "../state";
import { getFunbox } from "@monkeytype/funbox";

export function buildEventLog(): EventLog {
  const context = {
    targetWords: [...TestWords.words.get().map((w) => w.textWithCommit)],
    mode: getTestSettings().mode,
    mode2: getMode2(getTestSettings(), getCurrentQuote()),
    hasKorean: getKoreanStatus(),
    bailedOut: getTestEnd()?.type === "bailedOut",
    ...(getTestSettings().mode === "custom" && {
      customTextLimitMode: getTestSettings().customText.limit.mode,
      customTextLimitValue: getTestSettings().customText.limit.value,
    }),
    ...(getTestSettings().funbox.length !== 0 && {
      isFunboxWithNospacePropertyActive: getFunbox(
        getTestSettings().funbox,
      ).some((fb) => fb.properties?.includes("nospace") ?? false),
    }),
  };

  return {
    version: EVENT_LOG_VERSION,
    context,
    events: getAllTestEvents(),
  };
}

let keydownEvents: KeydownEvent[] = [];
let keyupEvents: KeyupEvent[] = [];
let timerEvents: TimerEvent[] = [];
let inputEvents: InputEvent[] = [];
let compositionEvents: CompositionTestEvent[] = [];

let cachedAllEvents: TestEventNoMs[] | undefined;

const sortTieRank = (type: TestEventType): number =>
  type === "keyup" ? 0 : type === "keydown" ? 1 : type === "timer" ? 3 : 2;

let noCodeIndex = 0;
let pressedKeys: Map<
  Keycode | "NoCode" | `NoCode${number}`,
  {
    timestamp: number;
  }
> = new Map();

// set by finish() once held keys are released: later events are dropped
let frozen = false;

/** finish(): drops every event logged from now until the next reset. */
export function freezeEvents(): void {
  frozen = true;
}

export function logTestEvent(
  type: TestEventType,
  now: number,
  eventData: TestEventData,
): void {
  if (frozen) return;
  invalidateCache();

  now = roundTo2(now);

  if (!isSafeNumber(now)) {
    throw new Error(`Invalid timestamp: ${now}`);
  }

  //strip undefined values from eventData
  eventData = Object.fromEntries(
    Object.entries(eventData).filter(([_, v]) => v !== undefined),
  ) as TestEventData;

  if (type === "keydown") {
    const data = eventData as KeydownEventData;
    // input only logs tracked keys (input/helpers/test-event-code.ts)
    const code = data.code as Keycode | "NoCode";

    if (pressedKeys.has(code)) {
      pressedKeys.delete(code);
      keyupEvents.push({
        type: "keyup",
        ms: now,
        testMs: 0,
        data: { ...data, code },
      });
    }

    let key: Keycode | "NoCode" | `NoCode${number}` = code;
    if (key === "NoCode") {
      key = `NoCode${noCodeIndex}`;
      noCodeIndex++;
    }

    pressedKeys.set(key, {
      timestamp: now,
    });

    keydownEvents.push({
      type,
      ms: now,
      testMs: 0,
      data: { ...data, code: key },
    });
  } else if (type === "keyup") {
    const data = eventData as KeyupEventData;
    const code = data.code;

    let key: Keycode | "NoCode" | `NoCode${number}` = code;

    // already indexed codes (NoCode1, e.g. from forceReleaseAllKeys) stay
    if (code === "NoCode") {
      key = `NoCode${noCodeIndex - 1}`;
      if (!pressedKeys.has(key)) {
        return;
      }
      noCodeIndex--;
    }

    if (!pressedKeys.has(key)) {
      //not pressed - ignore
      return;
    }

    pressedKeys.delete(key);

    keyupEvents.push({
      type,
      ms: now,
      testMs: 0,
      data: { ...data, code: key },
    });
  } else if (type === "timer") {
    const event: TimerEvent = {
      type,
      ms: now,
      testMs: 0,
      data: eventData as TimerEventData,
    };
    timerEvents.push(event);
    recordEventForCache(event);
  } else if (type === "input") {
    const event: InputEvent = {
      type,
      ms: now,
      testMs: 0,
      data: eventData as InputEventData,
    };
    inputEvents.push(event);
    recordEventForCache(event);
  } else if (type === "composition") {
    compositionEvents.push({
      type,
      ms: now,
      testMs: 0,
      data: eventData as CompositionTestEventData,
    });
  } else {
    throw new Error(`Unsupported event type: ${type}`);
  }
  console.debug(`Test events - logTestEvent - ${now}ms - ${type}`, eventData);
  scheduleLiveStatsFlush();
}

function invalidateCache(): void {
  cachedAllEvents = undefined;
}

export function getCurrentInput(): string {
  const last = inputEvents[inputEvents.length - 1];

  if (last !== undefined) {
    const lastWordIndex = last.data.wordIndex;
    //just advanced to a new word - no input event for it yet
    if (lastWordIndex + 1 === getActiveWordIndex()) return "";
    //last event is for the active word - return its snapshot
    if (
      lastWordIndex === getActiveWordIndex() &&
      last.data.inputValue !== undefined
    ) {
      return last.data.inputValue;
    }
  }

  return getInputFromDom(
    getEventsForWord(getAllTestEvents(), getActiveWordIndex()),
  );
}

export function getInputForWord(wordIndex: number): string {
  return getInputFromDom(getEventsForWord(getAllTestEvents(), wordIndex));
}

export function cleanupData(): void {
  const timerStart = timerEvents.find((e) => e.data.event === "start");
  const timerEnd = timerEvents.find((e) => e.data.event === "end");

  if (timerStart !== undefined) {
    // keep only the last pre-start keydown; drop all pre-start keyups
    let lastPreStartKeydown: KeydownEvent | undefined;
    for (const e of keydownEvents) {
      if (e.ms < timerStart.ms) lastPreStartKeydown = e;
      else break;
    }
    keydownEvents = keydownEvents.filter(
      (e) => e.ms >= timerStart.ms || e === lastPreStartKeydown,
    );
    keyupEvents = keyupEvents.filter((e) => e.ms >= timerStart.ms);
  }

  if (timerEnd !== undefined) {
    inputEvents = inputEvents.filter((e) => e.ms <= timerEnd.ms);
    const postEndKeydownCodes = new Set(
      keydownEvents.filter((e) => e.ms > timerEnd.ms).map((e) => e.data.code),
    );
    keydownEvents = keydownEvents.filter((e) => e.ms <= timerEnd.ms);
    keyupEvents = keyupEvents.filter(
      (e) => e.ms <= timerEnd.ms || !postEndKeydownCodes.has(e.data.code),
    );
    recomputeLiveCache();
  }

  invalidateCache();
}

function recomputeLiveCache(): void {
  resetLiveCache();
  for (const e of inputEvents) recordEventForCache(e);
  for (const e of timerEvents) recordEventForCache(e);
}

export function getAllTestEvents(): TestEventNoMs[] {
  if (cachedAllEvents !== undefined) return cachedAllEvents;

  const total =
    keydownEvents.length +
    keyupEvents.length +
    timerEvents.length +
    inputEvents.length +
    compositionEvents.length;

  if (total === 0) {
    cachedAllEvents = [];
    return cachedAllEvents;
  }

  const firstEventMs = Math.min(
    ...[
      keydownEvents[0]?.ms,
      keyupEvents[0]?.ms,
      timerEvents[0]?.ms,
      inputEvents[0]?.ms,
      compositionEvents[0]?.ms,
    ].filter((ms): ms is number => ms !== undefined),
  );

  const startEventMs =
    timerEvents.find((e) => e.data.event === "start")?.ms ?? firstEventMs;

  if (!isSafeNumber(startEventMs)) {
    throw new Error(`Invalid startEventMs: ${startEventMs}`);
  }

  const merged = new Array<TestEvent>(total);
  let p = 0;
  for (const e of keydownEvents) merged[p++] = e;
  for (const e of keyupEvents) merged[p++] = e;
  for (const e of timerEvents) merged[p++] = e;
  for (const e of inputEvents) merged[p++] = e;
  for (const e of compositionEvents) merged[p++] = e;

  cachedAllEvents = merged
    .sort((a, b) => a.ms - b.ms || sortTieRank(a.type) - sortTieRank(b.type))
    .map(
      (event) =>
        ({
          type: event.type,
          testMs: roundTo2(event.ms - startEventMs),
          data: event.data,
        }) as TestEventNoMs,
    );

  return cachedAllEvents;
}

export function logEventsDataToTheConsole(): void {
  console.debug(
    getAllTestEvents().map((event) => {
      const d = event.data;
      let e = {
        ...event,
        ...event.data,
      };
      //@ts-expect-error just for logging
      delete e.data;
      //@ts-expect-error just for logging
      e = {
        ...e,
        ...d,
      };
      return e;
    }),
  );
}

export function logEventsDataToTheConsoleTable(): void {
  console.table(
    getAllTestEvents().map((event) => {
      const d = event.data;
      let e = {
        ...event,
        ...event.data,
      };
      //@ts-expect-error just for logging
      delete e.data;
      //@ts-expect-error just for logging
      e = {
        ...e,
        ...d,
      };
      return e;
    }),
  );
}

export function resetTestEvents(): void {
  keydownEvents = [];
  keyupEvents = [];
  timerEvents = [];
  inputEvents = [];
  compositionEvents = [];
  invalidateCache();
  pressedKeys = new Map();
  noCodeIndex = 0;
  frozen = false;
  resetLiveCache();
  scheduleLiveStatsFlush();
}

export function getPressedKeys(): Map<
  Keycode | "NoCode" | `NoCode${number}`,
  { timestamp: number }
> {
  return pressedKeys;
}

export function forceReleaseAllKeys(): void {
  const keydownMsByCode = new Map<string, number>();
  for (const e of keydownEvents) keydownMsByCode.set(e.data.code, e.ms);

  const durations: number[] = [];
  for (const e of keyupEvents) {
    const downMs = keydownMsByCode.get(e.data.code);
    if (downMs === undefined) continue;
    const d = e.ms - downMs;
    if (d > 0) durations.push(d);
    keydownMsByCode.delete(e.data.code);
  }

  // empty → test ended with all keys still held; will be "too short" anyway, magic number is fine
  const avg = durations.length === 0 ? 80 : roundTo2(mean(durations));

  for (const [key, { timestamp }] of pressedKeys.entries()) {
    logTestEvent("keyup", timestamp + avg, {
      code: key, //entries is not picking up the type
      estimated: true,
    });
  }
}

export const __testing = {
  resetPressedKeys(): void {
    pressedKeys = new Map();
    noCodeIndex = 0;
  },
};
