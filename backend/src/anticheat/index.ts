const hasAnticheatImplemented = process.env["BYPASS_ANTICHEAT"] === "true";

import { CompletedEvent } from "@monkeytype/schemas/results";
import Logger from "../utils/logger";
import type {
  AnticheatVerdict,
  EventLogUploadContext,
  KeyContext,
  ResultContext,
} from "@monkeytype/schemas/anticheat";

export function implemented(): boolean {
  if (hasAnticheatImplemented) {
    Logger.warning("BYPASS_ANTICHEAT is enabled! Running without anti-cheat.");
  }
  return hasAnticheatImplemented;
}

export function validateResult(
  _result: CompletedEvent,
  _ctx: ResultContext,
): AnticheatVerdict {
  Logger.warning("No anticheat module found, result will not be validated.");
  return { pass: true, logs: [] };
}

export function validateKeys(
  _result: CompletedEvent,
  _ctx: KeyContext,
): AnticheatVerdict {
  Logger.warning("No anticheat module found, key data will not be validated.");
  return { pass: true, logs: [] };
}

/**
 * `ctx.eventLog` is the compressed event log, as uploaded. Every check,
 * decompressing included, happens here.
 */
export async function validateEventLog(
  _result: CompletedEvent,
  _ctx: EventLogUploadContext,
): Promise<AnticheatVerdict> {
  Logger.warning("No anticheat module found, event log will not be validated.");
  return { pass: true, logs: [] };
}
