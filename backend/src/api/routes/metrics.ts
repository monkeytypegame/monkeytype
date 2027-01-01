import { Application, NextFunction, Request, Response } from "express";
import { createHash, timingSafeEqual } from "crypto";
import { register } from "prom-client";
import { countRequests } from "../../middlewares/request-timing";
import MonkeyError from "../../utils/error";
import { isDevEnvironment } from "../../utils/misc";

/** Alloy scrapes this, see api/alloy/config.alloy in the infrastructure repo. */
const METRICS_PATH = "/stats/metrics";

/**
 * Adds the metrics endpoint, and starts counting requests. Scrapes and requests
 * that earlier middlewares answer are not counted.
 */
export function addMetrics(app: Application): void {
  app.get(METRICS_PATH, requireStatsLogin, async (_req, res) => {
    const metrics = await register.metrics();
    res.setHeader("Content-Type", register.contentType);
    res.end(metrics);
  });

  app.use(countRequests);
}

/** Checks the password on every request. There are no sessions. */
function requireStatsLogin(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (isDevEnvironment() || hasValidStatsLogin(req.headers.authorization)) {
    next();
    return;
  }

  res.setHeader("WWW-Authenticate", 'Basic realm="stats", charset="UTF-8"');
  next(new MonkeyError(401, "Unauthorized", "stats"));
}

function hasValidStatsLogin(authHeader: string | undefined): boolean {
  const username = process.env["STATS_USERNAME"] ?? "";
  const password = process.env["STATS_PASSWORD"] ?? "";
  if (username === "" || password === "") return false;

  const [scheme, credentials] = (authHeader ?? "").split(" ");
  if (scheme?.toLowerCase() !== "basic" || credentials === undefined) {
    return false;
  }

  return isEqual(
    Buffer.from(credentials, "base64").toString("utf8"),
    `${username}:${password}`,
  );
}

function isEqual(a: string, b: string): boolean {
  const hash = (value: string): Buffer =>
    createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(a), hash(b));
}
