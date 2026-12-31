import type { NextFunction, Request, Response } from "express";
import { ExpressRequestWithContext } from "../api/types";
import Logger from "../utils/logger";
import {
  runWithTiming,
  SLOW_REQUEST_MS,
  type RequestTiming,
} from "../utils/request-timing";

type EndedRequest = {
  method: string;
  /** e.g. /users/:uidOrName/profile, or "unmatched". Safe to use as a label. */
  route: string;
  /** Like nginx, 499 if the client gave up. */
  status: number;
  durationMs: number;
  uid: string;
  timing: RequestTiming;
};

/**
 * Measures requests. Has to be the first middleware, so that it covers all
 * others.
 */
export function requestTimingMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  runWithTiming((timing) => {
    // unlike "finish", this also happens when the client gives up
    res.once("close", () => {
      const { ctx } = req as Partial<ExpressRequestWithContext>;
      onRequestEnd({
        method: req.method,
        route: getRoute(req),
        status: res.writableFinished ? res.statusCode : 499,
        durationMs: timing.totalMs,
        uid: ctx?.decodedToken.uid ?? "",
        timing,
      });
    });

    next();
  });
}

/** Runs once for every request, the place for everything that records them. */
function onRequestEnd(request: EndedRequest): void {
  if (request.durationMs > SLOW_REQUEST_MS) logSlowRequest(request);
}

/**
 * The log pipeline parses this format, see api/alloy/config.alloy in the
 * infrastructure repo. Change both together.
 */
function logSlowRequest(request: EndedRequest): void {
  const { method, route, status, durationMs, uid, timing } = request;
  const details = [
    status,
    method,
    route,
    `request_id=${timing.id}`,
    `total_ms=${Math.round(durationMs)}`,
    `auth_ms=${Math.round(timing.auth.ms)}`,
    `mongodb_ms=${Math.round(timing.mongodb.ms)}`,
    `mongodb_calls=${timing.mongodb.calls}`,
    `redis_ms=${Math.round(timing.redis.ms)}`,
    `redis_calls=${timing.redis.calls}`,
  ].join(" ");

  Logger.info(`slow_request\t${uid.replace(/\s+/g, "")}\t${details}`);
}

/** Never the url, it can have secrets in it. */
function getRoute(req: Request): string {
  // for some reason route is not in the types
  // oxlint-disable-next-line no-unsafe-member-access
  const path = req.route?.path as unknown;
  return typeof path === "string" ? req.baseUrl + path : "unmatched";
}
