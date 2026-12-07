import type { CompletedEvent } from "./results";
import type { EventLog } from "./event-log";

// Contract between the backend and the private anticheat module, which
// imports these types from here so it resolves the same way in dev and at
// deploy.

/**
 * A log the backend writes for the anticheat module, which does no I/O
 * itself.
 */
export type AnticheatLog = {
  event: string;
  message: string | Record<string, unknown>;
  /** written with addImportantLog instead of addLog */
  important?: boolean;
};

export type AnticheatVerdict = {
  pass: boolean;
  /** in the order they were produced, including logs of passing checks */
  logs: AnticheatLog[];
};

export type ResultContext = {
  clientVersion: string;
  uaStringifiedObject: string;
  lbOptOut: boolean;
};

/** key timings in ms, from the uploaded event log */
export type KeyTimingsContext = {
  /** time between consecutive keydowns (`getKeypressSpacing`) */
  keySpacing: number[];
  /** how long each key was held (`getKeypressDurations`) */
  keyDuration: number[];
};

export type EventLogContext = {
  /** the uploaded event log, decompressed by the backend */
  eventLog: EventLog;
  clientVersion: string;
  lbOptOut: boolean;
};

/**
 * What `backend/src/anticheat/index.ts` exports: the public stub, replaced
 * by the private implementation at deploy.
 */
export type AnticheatModule = {
  implemented: () => boolean;
  validateResult: (
    result: CompletedEvent,
    ctx: ResultContext,
  ) => AnticheatVerdict;
  /**
   * The bot check: only called for a result that `needsBotCheck`
   * (`@monkeytype/event-log/util`) from an unverified user on the
   * leaderboards. A failing verdict autobans.
   */
  validateKeyTimings: (
    result: CompletedEvent,
    ctx: KeyTimingsContext,
  ) => AnticheatVerdict;
  /**
   * Called for every result whose event log the backend uses (bot check or
   * saved event log). A failing verdict rejects the result, no autoban.
   */
  validateEventLog: (
    result: CompletedEvent,
    ctx: EventLogContext,
  ) => AnticheatVerdict;
};
