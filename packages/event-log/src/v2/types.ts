import { TestEventNoMs } from "../events";
import { EventLogContext } from "../v1";

export const EVENT_LOG_V2_VERSION = 2;

type ToV2<E> = E extends { testMs: number }
  ? Omit<E, "testMs"> & { deltaCentiMs: number }
  : never;
export type TestEventV2 = ToV2<TestEventNoMs>;

/**
 * Same as V1, but ach event's `testMs` is replaced by `deltaCentiMs`,
 * the integer time since the previous event in hundredths of a ms (the first
 * one's since test start, so it can be negative). Repeating deltas compress far
 * better than absolute timestamps.
 */
export type EventLogV2 = {
  version: typeof EVENT_LOG_V2_VERSION;
  context: EventLogContext;
  events: TestEventV2[];
};
