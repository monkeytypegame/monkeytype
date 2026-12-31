import { Application, NextFunction, Request, Response } from "express";
import {
  getMiddleware as getSwaggerMiddleware,
  RequestResponseRecord,
} from "swagger-stats";
import { createHash, timingSafeEqual } from "crypto";
import { getAuthScheme } from "../../middlewares/auth";
import { isDevEnvironment } from "../../utils/misc";
import { readFileSync } from "fs";
import Logger from "../../utils/logger";
import MonkeyError from "../../utils/error";
import { tryCatchSync } from "@monkeytype/util/trycatch";

const STATS_PATH = "/stats";

/** The only request headers swagger-stats may keep. Never add credentials. */
const RECORDED_HEADERS = ["user-agent", "x-client-version", "content-type"];

/** What swagger-stats adds to each request, only the part we use. */
type RequestWithStats = Request & { sws?: { originalUrl?: string } };

function addSwaggerMiddlewares(app: Application): void {
  const openApiSpec = `${__dirname}/../../../dist/static/api/openapi.json`;

  const { data: spec, error } = tryCatchSync(
    () =>
      JSON.parse(readFileSync(openApiSpec, "utf8")) as Record<string, unknown>,
  );

  if (error) {
    Logger.warning(
      `Cannot read openApi specification from ${openApiSpec}. Swagger stats will not fully work.`,
    );
  }

  app.use(STATS_PATH, requireStatsLogin);

  app.use(
    getSwaggerMiddleware({
      name: "Monkeytype API",
      uriPath: STATS_PATH,
      // requireStatsLogin checks the login instead
      authentication: false,
      apdexThreshold: 100,
      swaggerSpec: spec ?? {},
      onResponseFinish: (_req, _res, record) => {
        removeSensitiveData(record);
      },
    }),
  );

  // Requests to unknown endpoints are counted by their url, in the metrics too.
  app.use((req: RequestWithStats, _res: Response, next: NextFunction) => {
    if (req.sws !== undefined) {
      req.sws.originalUrl = withoutQuery(req.sws.originalUrl);
    }
    next();
  });
}

/**
 * Checks the password on every request. There are no sessions, browsers and
 * Alloy send it each time.
 */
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

/**
 * swagger-stats keeps the slowest requests and the last errors in full, and
 * shows them on the stats page. That includes login tokens, ApeKeys, new
 * passwords, emails and IP addresses. Do not remove this.
 *
 * Only what is listed here is kept. The metrics don't use these records.
 */
function removeSensitiveData(record: RequestResponseRecord): void {
  const { request, response } = record.http;

  const headers: Record<string, string> = {};
  for (const name of RECORDED_HEADERS) {
    const value = request.headers?.[name];
    if (typeof value === "string") headers[name] = value;
  }
  // only the kind of login, without the token
  const authHeader = request.headers?.authorization;
  if (typeof authHeader === "string") {
    headers["authorization"] = getAuthScheme(authHeader);
  }

  record.http.request = {
    url: withoutQuery(request.url),
    route_path: request.route_path,
    clength: request.clength,
    headers,
  };
  record.http.response = {
    code: response.code,
    class: response.class,
    phrase: response.phrase,
    clength: response.clength,
  };

  record.path = withoutQuery(record.path);
  record.query = withoutQuery(record.query);
  record.api = {
    path: withoutQuery(record.api?.path),
    query: withoutQuery(record.api?.query),
  };
  record.ip = "";
  record.real_ip = "";
  record.port = "";
}

function withoutQuery(url: string | undefined): string {
  return url?.split("?")[0] ?? "";
}

export default addSwaggerMiddlewares;
