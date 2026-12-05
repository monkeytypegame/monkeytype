import type {
  TestEventNoMs,
  TestEventType,
} from "@monkeytype/schemas/event-log";

// The stored event shapes live in @monkeytype/schemas/event-log. The live log
// also keeps `ms`, the raw performance.now() timestamp.
type WithMs<T extends TestEventType> = Extract<TestEventNoMs, { type: T }> & {
  ms: number;
};

export type KeydownEvent = WithMs<"keydown">;
export type KeyupEvent = WithMs<"keyup">;
export type TimerEvent = WithMs<"timer">;
export type InputEvent = WithMs<"input">;
export type CompositionTestEvent = WithMs<"composition">;
export type TestEvent =
  | KeydownEvent
  | KeyupEvent
  | TimerEvent
  | InputEvent
  | CompositionTestEvent;
