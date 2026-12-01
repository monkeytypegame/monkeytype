import { EventLogV1 } from "../v1";
import { EVENT_LOG_V2_VERSION, EventLogV2 } from "./schema";

export function fromV1(log: EventLogV1): EventLogV2 {
  let previous = 0;
  const events = log.events.map((event) => {
    // testMs is roundTo2'd, so centi-ms is exact up to float noise
    const centiMs = Math.round(event.testMs * 100);
    const deltaCentiMs = centiMs - previous;
    previous = centiMs;
    const { testMs: _testMs, ...rest } = event;
    return { ...rest, deltaCentiMs };
  });
  return { version: EVENT_LOG_V2_VERSION, context: log.context, events };
}

export function toV1(log: EventLogV2): EventLogV1 {
  let centiMs = 0;
  const events = log.events.map((event) => {
    centiMs += event.deltaCentiMs;
    const { deltaCentiMs: _delta, ...rest } = event;
    return { ...rest, testMs: centiMs / 100 };
  });
  return { version: 1, context: log.context, events };
}
