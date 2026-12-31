import MonkeyError from "../utils/error";
import type { Response, NextFunction, Request } from "express";
import { RateLimiterMemory } from "rate-limiter-flexible";
import {
  ipKeyGenerator,
  rateLimit,
  RateLimitRequestHandler,
  type Options,
} from "express-rate-limit";
import { isDevEnvironment } from "../utils/misc";
import { TsRestRequestHandler } from "@ts-rest/express";
import {
  limits,
  RateLimiterId,
  RateLimitOptions,
  Window,
} from "@monkeytype/contracts/rate-limit/index";
import statuses from "../constants/monkey-status-codes";
import { recordGlobalRateLimit } from "../utils/prometheus";
import { getMetadata } from "./utility";
import {
  ExpressRequestWithContext,
  TsRestRequestWithContext,
} from "../api/types";
import { AppRoute, AppRouter } from "@ts-rest/core";

export const REQUEST_MULTIPLIER = isDevEnvironment() ? 100 : 1;

function createLimitHandler(
  source: string,
): (
  req: ExpressRequestWithContext,
  res: Response,
  next: NextFunction,
  options: Options,
) => void {
  return (req) => {
    if (req.ctx.decodedToken.type === "ApeKey") {
      throw new MonkeyError(
        statuses.APE_KEY_RATE_LIMIT_EXCEEDED.code,
        statuses.APE_KEY_RATE_LIMIT_EXCEEDED.message,
        source,
      );
    }
    throw new MonkeyError(
      429,
      "Request limit reached, please try again later.",
      source,
    );
  };
}

export const getKey = (req: Request, _res: Response): string => {
  const ip =
    (req.headers["cf-connecting-ip"] as string) ||
    (req.headers["x-forwarded-for"] as string) ||
    (req.ip as string) ||
    "255.255.255.255";
  const key = ipKeyGenerator(ip);
  return key;
};

const getKeyWithUid = (
  req: ExpressRequestWithContext,
  _res: Response,
): string => {
  const uid = req?.ctx?.decodedToken?.uid;
  const useUid = uid !== undefined && uid !== "";

  return useUid ? uid : getKey(req, _res);
};

function initialiseLimiters(): Record<RateLimiterId, RateLimitRequestHandler> {
  const keys = Object.keys(limits) as RateLimiterId[];

  const convert = (
    id: RateLimiterId,
    options: RateLimitOptions,
  ): RateLimitRequestHandler => {
    return rateLimit({
      windowMs: convertWindowToMs(options.window),
      limit: options.max * REQUEST_MULTIPLIER,
      handler: createLimitHandler(id),
      keyGenerator: getKeyWithUid,
    });
  };

  return keys.reduce((output, key) => {
    output[key] = convert(key, limits[key]);
    return output;
  }, {}) as Record<RateLimiterId, RateLimitRequestHandler>;
}

// oxlint-disable-next-line typescript/consistent-return all the cases are covered
function convertWindowToMs(window: Window): number {
  if (typeof window === "number") return window;
  switch (window) {
    case "second":
      return 1000;
    case "minute":
      return 60 * 1000;
    case "hour":
      return 60 * 60 * 1000;
    case "day":
      return 24 * 60 * 60 * 1000;
  }
}

//visible for testing
export const requestLimiters: Record<RateLimiterId, RateLimitRequestHandler> =
  initialiseLimiters();

export function rateLimitRequest<
  T extends AppRouter | AppRoute,
>(): TsRestRequestHandler<T> {
  return async (
    req: TsRestRequestWithContext,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    const metadataRateLimit = getMetadata(req).rateLimit;
    if (metadataRateLimit === undefined) {
      next();
      return;
    }

    const hasApeKeyLimiterId = typeof metadataRateLimit === "object";
    let rateLimiterId: RateLimiterId;

    if (req.ctx.decodedToken.type === "ApeKey") {
      rateLimiterId = hasApeKeyLimiterId
        ? metadataRateLimit.apeKey
        : "defaultApeRateLimit";
    } else {
      rateLimiterId = hasApeKeyLimiterId
        ? metadataRateLimit.normal
        : metadataRateLimit;
    }

    const rateLimiter = requestLimiters[rateLimiterId];
    if (rateLimiter === undefined) {
      next(
        new MonkeyError(
          500,
          `Unknown rateLimiterId '${rateLimiterId}', how did you manage to do this?`,
        ),
      );
    } else {
      await rateLimiter(req, res, next);
    }
  };
}

// Root Rate Limit
export const rootRateLimiter = rateLimit({
  windowMs: 60 * 1000 * 60,
  limit: 1000 * REQUEST_MULTIPLIER,
  keyGenerator: getKey,
  handler: (_req, _res, _next, _options): void => {
    recordGlobalRateLimit("root");
    throw new MonkeyError(
      429,
      "Maximum API request (root) limit reached. Please try again later.",
      "root rate limit",
    );
  },
});

// Bad Authentication Rate Limiter
const badAuthRateLimiter = new RateLimiterMemory({
  points: 30 * REQUEST_MULTIPLIER,
  duration: 60 * 60, //one hour seconds
});

export async function badAuthRateLimiterHandler(
  req: ExpressRequestWithContext,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const badAuthEnabled =
    req?.ctx?.configuration?.rateLimiting?.badAuthentication?.enabled;
  if (!badAuthEnabled) {
    next();
    return;
  }

  try {
    const key = getKey(req, res);
    const rateLimitStatus = await badAuthRateLimiter.get(key);

    if (rateLimitStatus !== null && rateLimitStatus?.remainingPoints <= 0) {
      recordGlobalRateLimit("bad_auth");
      throw new MonkeyError(
        429,
        "Too many bad authentication attempts, please try again later.",
        "bad authentication rate limit",
      );
    }
  } catch (error) {
    next(error);
    return;
  }

  next();
}

export async function incrementBadAuth(
  req: ExpressRequestWithContext,
  res: Response,
  status: number,
): Promise<void> {
  const { enabled, penalty, flaggedStatusCodes } =
    req?.ctx?.configuration?.rateLimiting?.badAuthentication ?? {};

  if (!enabled || !flaggedStatusCodes.includes(status)) {
    return;
  }

  try {
    const key = getKey(req, res);
    await badAuthRateLimiter.penalty(key, penalty);
  } catch {}
}

export const webhookLimit = rateLimit({
  windowMs: 1000,
  limit: 1 * REQUEST_MULTIPLIER,
  keyGenerator: getKeyWithUid,
  handler: createLimitHandler("webhookLimit"),
});
