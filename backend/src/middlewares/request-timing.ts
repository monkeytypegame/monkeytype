import type { NextFunction, Request, Response } from "express";
import { ExpressRequestWithContext } from "../api/types";
import Logger from "../utils/logger";
import { runWithTiming } from "../utils/request-timing";

/**
 * Measures requests and logs the slow ones. Has to be the first middleware, so
 * that it covers all others.
 */
export function requestTimingMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  runWithTiming((timing) => {
    // unlike "finish", this also happens when the client gives up
    res.once("close", () => {
      if (!timing.isSlow) return;

      const { decodedToken } = (req as Partial<ExpressRequestWithContext>)
        .ctx ?? { decodedToken: undefined };
      const uid = decodedToken?.uid.replace(/\s+/g, "") ?? "";
      // like nginx, 499 if the client gave up
      const status = res.writableFinished ? res.statusCode : 499;

      // The log pipeline parses this format, see api/alloy/config.alloy in the
      // infrastructure repo. Change both together.
      Logger.info(
        [
          "slow_request",
          uid,
          [
            status,
            req.method,
            getRoute(req),
            `request_id=${timing.id}`,
            `total_ms=${Math.round(timing.totalMs)}`,
            `auth_ms=${Math.round(timing.auth.ms)}`,
            `mongodb_ms=${Math.round(timing.mongodb.ms)}`,
            `mongodb_calls=${timing.mongodb.calls}`,
            `redis_ms=${Math.round(timing.redis.ms)}`,
            `redis_calls=${timing.redis.calls}`,
          ].join(" "),
        ].join("\t"),
      );
    });

    next();
  });
}

/** e.g. /users/:uidOrName/profile. Never the url, it can have secrets in it. */
function getRoute(req: Request): string {
  // for some reason route is not in the types
  // oxlint-disable-next-line no-unsafe-member-access
  const path = req.route?.path as unknown;
  return typeof path === "string" ? req.baseUrl + path : "unmatched";
}
