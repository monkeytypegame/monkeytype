import { setTimeout as sleep } from "node:timers/promises";
import express, { json, NextFunction, Request, Response } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import errorHandlingMiddleware from "../../src/middlewares/error";
import { requestTimingMiddleware } from "../../src/middlewares/request-timing";
import MonkeyError from "../../src/utils/error";
import Logger from "../../src/utils/logger";
import { redactText } from "../../src/utils/redact";
import { startCall } from "../../src/utils/request-timing";

const SLOW = 600;

async function call(part: "mongodb" | "redis", ms: number): Promise<void> {
  const endCall = startCall(part);
  await sleep(ms);
  endCall();
}

function buildApp(): express.Application {
  const app = express();
  app.use(requestTimingMiddleware);
  app.use(json());
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const uid = req.headers["x-uid"] ?? "";
    Object.assign(req, { ctx: { decodedToken: { uid } } });
    next();
  });
  app.get("/fast", (_req, res) => {
    res.json({});
  });
  app.post("/users/:name", async (req, res) => {
    for (const ms of req.body.mongodb as number[]) await call("mongodb", ms);
    for (const ms of req.body.redis as number[]) await call("redis", ms);
    await sleep(req.body.other as number);
    res.json({});
  });
  app.get("/parallel", async (_req, res) => {
    await Promise.all(
      [SLOW, SLOW, SLOW].map(async (ms) => call("mongodb", ms)),
    );
    res.json({});
  });
  app.get("/background", async (_req, res) => {
    void call("mongodb", SLOW + 200);
    await sleep(SLOW);
    res.json({});
  });
  app.get("/fail/:status", async (req) => {
    await sleep(Number(req.query["ms"]));
    throw new MonkeyError(Number(req.params.status), "Nope");
  });
  app.use(errorHandlingMiddleware);
  return app;
}

function parse(line: string): Record<string, string> {
  const [event, uid, details] = line.split("\t") as [string, string, string];
  const [status, method, route, ...rest] = details.split(" ");
  return {
    event,
    uid,
    status: status as string,
    method: method as string,
    route: route as string,
    ...(Object.fromEntries(rest.map((it) => it.split("="))) as object),
  };
}

describe("request timing middleware", () => {
  const app = buildApp();
  const infoMock = vi.spyOn(Logger, "info");
  const warningMock = vi.spyOn(Logger, "warning");
  const errorMock = vi.spyOn(Logger, "error");

  const slowLines = (): string[] =>
    infoMock.mock.calls
      .map(([line]) => line)
      .filter((it) => it.startsWith("slow_request"));

  beforeEach(() => {
    [infoMock, warningMock, errorMock].forEach((it) =>
      it.mockReset().mockReturnValue(undefined as never),
    );
  });

  it("doesn't log fast requests", async () => {
    await request(app).get("/fast").expect(200);
    expect(infoMock).not.toHaveBeenCalled();
  });

  it("logs slow requests without anything from the url or the body", async () => {
    await request(app)
      .post("/users/bob?token=secret")
      .set("x-uid", "uid1")
      .send({
        mongodb: [100, 200],
        redis: [50],
        other: 300,
        password: "secret",
      })
      .expect(200);

    expect(slowLines()).toEqual([
      expect.stringMatching(
        /^slow_request\tuid1\t200 POST \/users\/:name request_id=[\da-f-]{36} total_ms=\d+ auth_ms=0 mongodb_ms=\d+ mongodb_calls=2 redis_ms=\d+ redis_calls=1$/,
      ),
    ]);
    const line = slowLines()[0] as string;
    expect(redactText(line)).toBe(line);
  });

  it("keeps the times of concurrent requests apart", async () => {
    const requests = [
      { uid: "a", mongodb: [100, 100, 100], redis: [], other: 400 },
      { uid: "b", mongodb: [], redis: [250, 250], other: 200 },
      { uid: "c", mongodb: [500], redis: [100], other: 0 },
      { uid: "d", mongodb: [], redis: [], other: 650 },
    ];
    await Promise.all(
      requests.map(async ({ uid, ...body }) =>
        request(app)
          .post("/users/bob")
          .set("x-uid", uid)
          .send(body)
          .expect(200),
      ),
    );

    const lines = slowLines().map(parse);
    expect(lines).toHaveLength(requests.length);
    expect(new Set(lines.map((it) => it["request_id"])).size).toBe(4);
    for (const { uid, mongodb, redis } of requests) {
      const line = lines.find((it) => it["uid"] === uid);
      const sum = (times: number[]): number => times.reduce((a, b) => a + b, 0);
      expect(line).toMatchObject({
        mongodb_calls: `${mongodb.length}`,
        redis_calls: `${redis.length}`,
      });
      // no upper limits, timers are late on a busy machine
      const mongodbMs = Number(line?.["mongodb_ms"]);
      const redisMs = Number(line?.["redis_ms"]);
      expect(mongodbMs).toBeGreaterThanOrEqual(sum(mongodb) - 10);
      expect(redisMs).toBeGreaterThanOrEqual(sum(redis) - 10);
      if (mongodb.length === 0) expect(mongodbMs).toBe(0);
      if (redis.length === 0) expect(redisMs).toBe(0);
      expect(mongodbMs + redisMs).toBeLessThanOrEqual(
        Number(line?.["total_ms"]) + 2,
      );
    }
  });

  it("counts the time of parallel calls once", async () => {
    await request(app).get("/parallel").expect(200);

    const line = parse(slowLines()[0] as string);
    expect(line["mongodb_calls"]).toBe("3");
    expect(Number(line["mongodb_ms"])).toBeLessThanOrEqual(
      Number(line["total_ms"]),
    );
  });

  it("counts calls that outlive the response until the response", async () => {
    await request(app).get("/background").expect(200);
    await sleep(300);

    expect(slowLines()).toHaveLength(1);
    const line = parse(slowLines()[0] as string);
    expect(line["mongodb_calls"]).toBe("1");
    expect(Number(line["mongodb_ms"])).toBeLessThanOrEqual(
      Number(line["total_ms"]),
    );
  });

  it("logs requests that the client gave up on as 499", async () => {
    await expect(
      request(app)
        .post("/users/bob")
        .send({ mongodb: [], redis: [], other: 1000 })
        .timeout(SLOW),
    ).rejects.toThrow();
    await vi.waitFor(() => {
      expect(slowLines()).toHaveLength(1);
    });

    expect(parse(slowLines()[0] as string)["status"]).toBe("499");
  });

  it("logs unknown urls and failed bodies without the url", async () => {
    const slowApp = express();
    slowApp.use(requestTimingMiddleware);
    slowApp.use(async (_req: Request, _res: Response, next: NextFunction) => {
      await sleep(SLOW);
      next();
    });
    await request(slowApp).get("/secret?token=secret").expect(404);

    expect(parse(slowLines()[0] as string)).toMatchObject({
      uid: "",
      status: "404",
      route: "unmatched",
    });
  });

  it("adds the request id to the error line of slow and of failed requests", async () => {
    await request(app).get(`/fail/404?ms=${SLOW}`).expect(404);

    const id = parse(slowLines()[0] as string)["request_id"];
    expect(warningMock.mock.calls[0]?.[0]).toMatch(
      new RegExp(`^Error: Nope\\t404 GET .* auth=None\\nrequest_id=${id}$`),
    );

    await request(app).get("/fail/500?ms=0").expect(500);
    expect(errorMock.mock.calls[0]?.[0]).toMatch(/\nrequest_id=[\da-f-]{36}$/);
  });

  it("leaves the error line of fast client errors alone", async () => {
    await request(app).get("/fail/404?ms=0").expect(404);
    expect(warningMock.mock.calls[0]?.[0]).toMatch(/ auth=None$/);
  });
});
