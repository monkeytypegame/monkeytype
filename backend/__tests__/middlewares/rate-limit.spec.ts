import type { Response } from "express";
import { register } from "prom-client";
import { describe, expect, it, vi } from "vitest";
import type { ExpressRequestWithContext } from "../../src/api/types";
import {
  badAuthRateLimiterHandler,
  incrementBadAuth,
} from "../../src/middlewares/rate-limit";

describe("bad authentication rate limit", () => {
  it("should refuse and count requests over the limit", async () => {
    const badAuthentication = {
      enabled: true,
      penalty: 1_000_000,
      flaggedStatusCodes: [401],
    };
    const req = {
      headers: { "cf-connecting-ip": "203.0.113.7" },
      ctx: { configuration: { rateLimiting: { badAuthentication } } },
    } as unknown as ExpressRequestWithContext;
    const res = {} as Response;
    const next = vi.fn();

    await badAuthRateLimiterHandler(req, res, next);
    expect(next).toHaveBeenLastCalledWith();

    await incrementBadAuth(req, res, 401);
    await badAuthRateLimiterHandler(req, res, next);
    expect(next).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 429 }),
    );

    expect(await register.metrics()).toContain(
      'api_global_rate_limited_total{limiter="bad_auth"} 1',
    );
  });
});
