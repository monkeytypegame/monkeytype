import { getFunbox } from "@monkeytype/funbox";
import {
  type CompressedEventLog,
  type EventLog,
} from "@monkeytype/schemas/event-log";
import { getSavedEventLogSlot } from "@monkeytype/event-log/saved-event-log";
import { compressEventLog } from "@monkeytype/event-log/compress";
import { Configuration } from "@monkeytype/schemas/configuration";
import { CompletedEvent } from "@monkeytype/schemas/results";

/**
 * The `eventLog` sent with a result: the compressed event log, for results
 * that may become the user's saved event log (the server decides whether it
 * does). Undefined for any other result.
 */
export async function getEventLogUpload(
  result: CompletedEvent,
  eventLog: EventLog,
  config:
    | Pick<
        Configuration["results"]["savedEventLog"],
        "enabled" | "minWpm" | "keys"
      >
    | undefined,
): Promise<CompressedEventLog | undefined> {
  const funboxCanGetPb = getFunbox(result.funbox).every((f) => f.canGetPb);
  if (
    config === undefined ||
    getSavedEventLogSlot(result, funboxCanGetPb, config) === undefined
  ) {
    return undefined;
  }
  return compressEventLog(eventLog);
}
