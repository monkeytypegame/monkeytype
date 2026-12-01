import { EventLogV1 } from "./v1";
import { EventLogV2 } from "./v2/schema";
import * as V2 from "./v2/convert";

type EventLogByVersion = {
  1: EventLogV1;
  2: EventLogV2;
};
export type EventLogVersion = keyof EventLogByVersion;
export type AnyEventLog = EventLogByVersion[EventLogVersion];

type NonRuntimeVersion = Exclude<EventLogVersion, 1>;

/** Each version's steps to and from v1, the runtime format. */
const STEPS: {
  [V in NonRuntimeVersion]: {
    fromV1: (log: EventLogV1) => EventLogByVersion[V];
    toV1: (log: EventLogByVersion[V]) => EventLogV1;
  };
} = {
  2: V2,
};

/**
 * Converts an event log of any version into the given version, through v1: a
 * new version only adds its own `fromV1`/`toV1` and a line in `STEPS`.
 */
export function convert<V extends EventLogVersion>(
  log: AnyEventLog,
  version: V,
): EventLogByVersion[V] {
  // the generic return type can't be narrowed from `version` at runtime
  type Result = EventLogByVersion[V];
  if (log.version === version) return log as Result;
  const v1 = log.version === 1 ? log : STEPS[log.version].toV1(log);
  if (version === 1) return v1 as Result;
  return STEPS[version as NonRuntimeVersion].fromV1(v1) as Result;
}
