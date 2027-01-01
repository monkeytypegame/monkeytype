import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

export const SLOW_REQUEST_MS = 500;

/**
 * Measures how long at least one call was running. Calls at the same time
 * count once, so this is never more than the time of the whole request.
 */
class Stopwatch {
  calls = 0;
  private running = 0;
  private runningSince = 0;
  private finishedMs = 0;

  /** Returns the function that ends the call. */
  start(): () => void {
    this.calls++;
    if (this.running++ === 0) this.runningSince = performance.now();

    return () => {
      if (--this.running === 0) {
        this.finishedMs += performance.now() - this.runningSince;
      }
    };
  }

  /** Includes calls that are still running. */
  get ms(): number {
    return this.running === 0
      ? this.finishedMs
      : this.finishedMs + performance.now() - this.runningSince;
  }
}

/** Auth includes the MongoDB calls it makes, so the parts can overlap. */
export class RequestTiming {
  readonly id = randomUUID();
  readonly auth = new Stopwatch();
  readonly mongodb = new Stopwatch();
  readonly redis = new Stopwatch();
  /** Whether it belongs in the request metrics, see countRequests. */
  isCounted = false;
  private readonly startedAt = performance.now();

  get totalMs(): number {
    return performance.now() - this.startedAt;
  }

  get isSlow(): boolean {
    return this.totalMs > SLOW_REQUEST_MS;
  }
}

const storage = new AsyncLocalStorage<RequestTiming>();

export function runWithTiming(run: (timing: RequestTiming) => void): void {
  const timing = new RequestTiming();
  storage.run(timing, () => run(timing));
}

/** The timing of the request that the calling code runs for, if any. */
export function getRequestTiming(): RequestTiming | undefined {
  return storage.getStore();
}

/**
 * Starts a call for the current request. Has to be called where the call
 * starts: callbacks of database clients can run in another request's context.
 * @returns function that ends the call
 */
export function startCall(part: "auth" | "mongodb" | "redis"): () => void {
  return getRequestTiming()?.[part].start() ?? noop;
}

function noop(): void {
  // not in a request, e.g. a job
}
