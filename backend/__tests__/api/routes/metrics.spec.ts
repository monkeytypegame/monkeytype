import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express, { json, Application, Router } from "express";
import { register } from "prom-client";
import request from "supertest";
import { addMetrics } from "../../../src/api/routes/metrics";
import { requestTimingMiddleware } from "../../../src/middlewares/request-timing";
import * as Misc from "../../../src/utils/misc";
import MonkeyError from "../../../src/utils/error";
import { recordGlobalRateLimit } from "../../../src/utils/prometheus";

const USERNAME = "stats-user";
const PASSWORD = "stats:password";
const PATH = "/stats/metrics";

function buildApp(): Application {
  const app = express();
  app.use(requestTimingMiddleware);
  app.use(json());
  app.get("/refused-early", (_req, res) => {
    res.status(429).json({});
  });
  addMetrics(app);

  app.get("/users/:uidOrName/profile", (_req, res) => {
    res.json({});
  });
  app.post("/results", (_req, res) => {
    res.json({});
  });
  app.get("/slow", (_req, res) => {
    setTimeout(() => res.json({}), 200);
  });
  app.get("/fail", () => {
    throw new MonkeyError(503, "Nope");
  });
  const docs = Router();
  docs.use("/internal", (_req, res) => {
    res.json({});
  });
  app.use("/docs", docs);

  app.use(
    (
      error: MonkeyError,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      res.status(error.status).json({ message: error.message });
    },
  );
  return app;
}

describe("metrics", () => {
  const app = buildApp();
  const isDevEnvironmentMock = vi.spyOn(Misc, "isDevEnvironment");

  const getMetrics = async (): Promise<string[]> => {
    const { text } = await request(app)
      .get(PATH)
      .auth(USERNAME, PASSWORD)
      .expect(200);
    return text.split("\n");
  };
  const getRequests = async (): Promise<string[]> =>
    (await getMetrics()).filter((it) => it.startsWith("api_request_total{"));

  beforeEach(() => {
    register.resetMetrics();
    isDevEnvironmentMock.mockReturnValue(false);
    vi.stubEnv("STATS_USERNAME", USERNAME);
    vi.stubEnv("STATS_PASSWORD", PASSWORD);
  });

  afterEach(() => {
    isDevEnvironmentMock.mockReset();
    vi.unstubAllEnvs();
  });

  describe("login", () => {
    it("should refuse without a login", async () => {
      const response = await request(app).get(PATH).expect(401);
      expect(response.headers["www-authenticate"]).toContain("Basic");
    });

    it.each([
      [USERNAME, "wrong"],
      ["wrong", PASSWORD],
      ["", ""],
      ["undefined", "undefined"],
    ])("should refuse the login %s:%s", async (username, password) => {
      await request(app).get(PATH).auth(username, password).expect(401);
    });

    it.each(["Basic", "Basic ???", "Bearer token", "x"])(
      "should refuse the authorization header %s",
      async (header) => {
        await request(app).get(PATH).set("Authorization", header).expect(401);
      },
    );

    it.each([
      ["", ""],
      ["undefined", "undefined"],
    ])(
      "should refuse every login if none is configured (%s:%s)",
      async (username, password) => {
        vi.stubEnv("STATS_USERNAME", undefined);
        vi.stubEnv("STATS_PASSWORD", undefined);

        await request(app).get(PATH).auth(username, password).expect(401);
      },
    );

    it("should allow the right login", async () => {
      const response = await request(app)
        .get(PATH)
        .auth(USERNAME, PASSWORD)
        .expect(200);
      expect(response.headers["content-type"]).toContain("text/plain");
    });

    it("should not need a login in dev", async () => {
      isDevEnvironmentMock.mockReturnValue(true);
      await request(app).get(PATH).expect(200);
    });

    it.each(["/stats", "/stats/", "/stats/stats"])(
      "should not have a stats page at %s",
      async (path) => {
        await request(app).get(path).auth(USERNAME, PASSWORD).expect(404);
      },
    );
  });

  describe("requests", () => {
    it("should count by method, route and status", async () => {
      await request(app).get("/users/bob/profile?a=b").expect(200);
      await request(app).get("/users/alice/profile/").expect(200);
      await request(app).get("/fail").expect(503);
      await request(app).get("/docs/internal").expect(200);
      await request(app).get("/DOCS/Internal").expect(200);

      expect(await getRequests()).toEqual([
        'api_request_total{method="GET",path="/users/{uidOrName}/profile",code="200"} 2',
        'api_request_total{method="GET",path="/fail",code="503"} 1',
        'api_request_total{method="GET",path="/docs/internal",code="200"} 2',
      ]);
    });

    it("should count all unknown urls together", async () => {
      await request(app).get("/unknown?secret=LEAKED").expect(404);
      await request(app).get("/LEAKED").expect(404);

      expect(await getRequests()).toEqual([
        'api_request_total{method="GET",path="unmatched",code="404"} 2',
      ]);
      expect((await getMetrics()).join("\n")).not.toContain("LEAKED");
    });

    it("should not count scrapes and requests answered earlier", async () => {
      await request(app).get(PATH).expect(401);
      await request(app).get("/refused-early").expect(429);

      expect(await getRequests()).toEqual([]);
    });

    it("should record the duration and size", async () => {
      await request(app).post("/results").send({ a: 1 }).expect(200);

      const metrics = await getMetrics();
      const labels = 'method="POST",path="/results"';
      expect(metrics).toContain(
        `api_request_duration_milliseconds_bucket{le="10000",${labels},code="200"} 1`,
      );
      expect(metrics).toContain(
        `api_request_duration_milliseconds_count{${labels},code="200"} 1`,
      );
      expect(metrics).toContain(`api_request_size_bytes_sum{${labels}} 7`);
      expect(metrics).toContain(`api_request_size_bytes_count{${labels}} 1`);
    });
  });

  it("should not count requests that the client gave up on", async () => {
    await expect(request(app).get("/slow").timeout(50)).rejects.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(await getRequests()).toEqual([]);
  });

  it("serves the metrics that the dashboards need", async () => {
    recordGlobalRateLimit("root");

    const metrics = await getMetrics();
    const text = metrics.join("\n");

    expect(text).toMatch(/^nodejs_eventloop_lag_p99_seconds [\d.e-]+$/m);
    expect(text).toMatch(/^process_cpu_seconds_total [\d.e-]+$/m);
    expect(metrics).toContain(
      'api_global_rate_limited_total{limiter="root"} 1',
    );
  });
});
