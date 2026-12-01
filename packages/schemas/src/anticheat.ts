import type { CompletedEvent, KeyStats } from "./results";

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

export type KeyContext = {
  keySpacingStats: KeyStats;
  keyDurationStats: KeyStats;
};

export type EventLogUploadContext = {
  /** base64 of gzip(JSON of event log v2), as uploaded, not yet decoded */
  eventLog: string;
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
  validateKeys: (result: CompletedEvent, ctx: KeyContext) => AnticheatVerdict;
  /** only called for a result that qualifies for the saved event log */
  validateEventLog: (
    result: CompletedEvent,
    ctx: EventLogUploadContext,
  ) => AnticheatVerdict;
};
