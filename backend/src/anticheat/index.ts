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
 * @param eventLog base64 of the gzipped v2 event log, as uploaded. Every
 * check, decoding included, happens here.
 */
export function validateEventLog(
  _result: CompletedEvent,
  _ctx: EventLogUploadContext,
): AnticheatVerdict {
  Logger.warning("No anticheat module found, event log will not be validated.");
  return { pass: true, logs: [] };
}
