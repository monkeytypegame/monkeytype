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

// Two kinds of check, kept apart in name and outcome:
// - validation (`validateResult`): does the data add up? The result's fields
//   agree with each other, with human limits and with the event log. A fail
//   rejects the result (463), no autoban. Logs `result_validation_error*`.
// - bot detection (`detectBot`): the data adds up, but did a human type it?
//   A fail rejects the result (465) and autobans. Logs `anticheat_*`.

export type ValidationContext = {
  clientVersion: string;
  uaStringifiedObject: string;
  lbOptOut: boolean;
  /**
   * the uploaded event log, decompressed by the backend; only when the
   * backend uses it (bot detection or saved event log)
   */
  eventLog?: EventLog;
};

/** key timings in ms, from the uploaded event log */
export type BotContext = {
  /** time between consecutive keydowns (`getKeypressSpacing`) */
  keySpacing: number[];
  /** how long each key was held (`getKeypressDurations`) */
  keyDuration: number[];
};

/**
 * What `backend/src/anticheat/index.ts` exports: the public stub, replaced
 * by the private implementation at deploy.
 */
export type AnticheatModule = {
  implemented: () => boolean;
  /** validation: called for every result */
  validateResult: (
    result: CompletedEvent,
    ctx: ValidationContext,
  ) => AnticheatVerdict;
  /**
   * bot detection: only called for a result that `needsBotCheck`
   * (`@monkeytype/event-log/util`) from an unverified user on the
   * leaderboards, after `validateResult` passed
   */
  detectBot: (result: CompletedEvent, ctx: BotContext) => AnticheatVerdict;
};
