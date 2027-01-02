import {
  getSavedEventLogSlot,
  needsBotCheck,
} from "@monkeytype/event-log/util";
import { getFunbox } from "@monkeytype/funbox";
import type { Configuration } from "@monkeytype/schemas/configuration";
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
