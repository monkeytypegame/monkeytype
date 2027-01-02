import * as ServerConfiguration from "../ape/server-configuration";
import { compressEventLog } from "@monkeytype/event-log/compress";
import {
  getSavedEventLogSlot,
  needsBotCheck,
} from "@monkeytype/event-log/util";
import { getFunbox } from "@monkeytype/funbox";
import type { Configuration } from "@monkeytype/schemas/configuration";
import type { EventLog } from "@monkeytype/schemas/event-log";
import type { CompletedEvent } from "@monkeytype/schemas/results";

/**
 * Whether to send the event log with a result: the bot check needs it or it
 * may become a saved event log. The server decides, and the user can only make
 * it need the log less often, so this holds for signed out results too. Logs
 * of long tests can exceed the request size limit, so don't send them for
 * nothing.
 */
export function mayNeedEventLog(
  result: CompletedEvent,
  savedEventLogConfig: Configuration["results"]["savedEventLog"] | undefined,
): boolean {
  if (needsBotCheck(result)) return true;
  if (savedEventLogConfig === undefined) return false;
  const funboxCanGetPb = getFunbox(result.funbox).every((f) => f.canGetPb);
  return (
    getSavedEventLogSlot(result, funboxCanGetPb, savedEventLogConfig) !==
    undefined
  );
}
/** The compressed event log to send with the result, if the server may need it. */
export async function getEventLogUpload(
  result: CompletedEvent,
  eventLog: EventLog,
): Promise<string | undefined> {
  let config = ServerConfiguration.get()?.results.savedEventLog;
  if (config === undefined && !needsBotCheck(result)) {
    try {
      await ServerConfiguration.configurationPromise;
      config = ServerConfiguration.get()?.results.savedEventLog;
    } catch (e) {
      // Without the saved log rules, avoid uploading a potentially oversized log.
      console.error("Failed to load configuration for the event log", e);
      return undefined;
    }
  }
  if (!mayNeedEventLog(result, config)) return undefined;
  try {
    return await compressEventLog(eventLog);
  } catch (e) {
    // the server rejects a qualifying result without it, with a message
    console.error("Failed to encode the event log", e);
    return undefined;
  }
}
