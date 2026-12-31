import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express, { json, Application } from "express";
import request from "supertest";
import addSwaggerMiddlewares from "../../../src/api/routes/swagger";
import * as Misc from "../../../src/utils/misc";
import MonkeyError from "../../../src/utils/error";
import {
  recordMongoCommand,
  recordRedisCommand,
} from "../../../src/utils/prometheus";

// the common test setup replaces it with a stub
vi.unmock("swagger-stats");

const USERNAME = "stats-user";
const PASSWORD = "stats:password";

const TOKEN = "LEAKED-TOKEN";
const APE_KEY = "LEAKED-APE-KEY";
const NEW_PASSWORD = "LEAKED-PASSWORD";
const EMAIL = "leaked@example.com";
const COOKIE = "LEAKED-COOKIE";
const QUERY = "LEAKED-QUERY";
const RESPONSE_HEADER = "LEAKED-RESPONSE";
const IPS = ["203.0.113.7", "203.0.113.9"];
const DATA_PATHS = ["/stats/stats", "/stats/metrics"];

function buildApp(): Application {
  const app = express();
  app.use(json());
  addSwaggerMiddlewares(app);

  app.all("/ok", (_req, res) => {
    res.setHeader("set-cookie", RESPONSE_HEADER);
    res.json({});
  });
  app.all("/fail", (_req, res) => {
    res.setHeader("set-cookie", RESPONSE_HEADER);
    res.status(401).json({});
  });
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

describe("swagger stats", () => {
  // swagger-stats registers global metrics, there can only be one per process
  const app = buildApp();
  const isDevEnvironmentMock = vi.spyOn(Misc, "isDevEnvironment");

  beforeEach(() => {
    isDevEnvironmentMock.mockReturnValue(false);
    vi.stubEnv("STATS_USERNAME", USERNAME);
    vi.stubEnv("STATS_PASSWORD", PASSWORD);
  });

  afterEach(() => {
    isDevEnvironmentMock.mockReset();
    vi.unstubAllEnvs();
  });

  describe("login", () => {
    it.each([...DATA_PATHS, "/stats", "/stats/"])(
      "should refuse %s without a login",
      async (path) => {
        const response = await request(app).get(path).expect(401);
        expect(response.headers["www-authenticate"]).toContain("Basic");
      },
    );

    it.each(DATA_PATHS)("should not accept a cookie for %s", async (path) => {
      await request(app)
        .get(path)
        .set("Cookie", "sws-session-id=session")
        .expect(401);
    });

    it.each([
      [USERNAME, "wrong"],
      ["wrong", PASSWORD],
      ["", ""],
      ["undefined", "undefined"],
    ])("should refuse the login %s:%s", async (username, password) => {
      await request(app)
        .get("/stats/stats")
        .auth(username, password)
        .expect(401);
    });

    it.each(["Basic", "Basic ???", "Bearer token", "x"])(
      "should refuse the authorization header %s",
      async (header) => {
        await request(app)
          .get("/stats/stats")
          .set("Authorization", header)
          .expect(401);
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

        await request(app)
          .get("/stats/stats")
          .auth(username, password)
          .expect(401);
      },
    );

    it.each([...DATA_PATHS, "/stats/"])(
      "should allow %s with the right login",
      async (path) => {
        const response = await request(app)
          .get(path)
          .auth(USERNAME, PASSWORD)
          .expect(200);
        // no session that would work without the password
        expect(response.headers["set-cookie"]).toBeUndefined();
      },
    );

    it("should not need a login in dev", async () => {
      isDevEnvironmentMock.mockReturnValue(true);
      await request(app).get("/stats/stats").expect(200);
    });

    it("should not affect other endpoints", async () => {
      await request(app).get("/ok").expect(200);
    });
  });

  describe("recorded requests", () => {
    let requestCount = 0;

    async function getRecords(
      field: "lasterrors" | "longestreq",
      path: string,
      authorization: string,
    ): Promise<{ text: string; record: any }> {
      // the records of all tests are in the same list
      const clientVersion = `test-${++requestCount}`;
      await request(app)
        .patch(`${path}?secret=${QUERY}`)
        .set("Authorization", authorization)
        .set("Cookie", `session=${COOKIE}`)
        .set("X-Forwarded-For", IPS[0] as string)
        .set("CF-Connecting-IP", IPS[1] as string)
        .set("X-Client-Version", clientVersion)
        .send({ newPassword: NEW_PASSWORD, email: EMAIL });

      const { text, body } = await request(app)
        .get(`/stats/stats?fields=${field}`)
        .auth(USERNAME, PASSWORD)
        .expect(200);

      const record = (body[field] as any[]).find(
        (it: any) =>
          it.http.request.headers["x-client-version"] === clientVersion,
      );
      expect(record).toBeDefined();
      expect(record.path).toBe(path);
      return { text, record };
    }

    it.each([
      ["lasterrors", "/fail", `Bearer ${TOKEN}`, "Bearer"],
      ["longestreq", "/ok", `Bearer ${TOKEN}`, "Bearer"],
      ["lasterrors", "/fail", `ApeKey ${APE_KEY}`, "ApeKey"],
      ["longestreq", "/ok", `ApeKey ${APE_KEY}`, "ApeKey"],
      ["lasterrors", "/fail", TOKEN, "Other"],
      ["lasterrors", "/fail", `${APE_KEY} x`, "Other"],
    ] as const)(
      "should not contain sensitive data in %s (%s, %s)",
      async (field, path, authorization, expectedAuth) => {
        const { text, record } = await getRecords(field, path, authorization);

        for (const secret of [
          TOKEN,
          APE_KEY,
          NEW_PASSWORD,
          EMAIL,
          COOKIE,
          QUERY,
          RESPONSE_HEADER,
          ...IPS,
        ]) {
          expect(text).not.toContain(secret);
        }

        expect(record.http.request.body).toBeUndefined();
        expect(record.http.request.headers.authorization).toBe(expectedAuth);
      },
    );

    it("should not count unknown endpoints with their query", async () => {
      await request(app).get(`/unknown?secret=${QUERY}`).expect(404);

      for (const path of ["/stats/metrics", "/stats/stats?fields=errors"]) {
        const { text } = await request(app)
          .get(path)
          .auth(USERNAME, PASSWORD)
          .expect(200);
        expect(text).toContain("/unknown");
        expect(text).not.toContain(QUERY);
      }
    });

    it("should still count requests in the metrics", async () => {
      await request(app).get("/ok").expect(200);

      const { text } = await request(app)
        .get("/stats/metrics")
        .auth(USERNAME, PASSWORD)
        .expect(200);

      expect(text).toMatch(/api_request_total\{[^}]*path="\/ok"[^}]*\} \d+/);
      expect(text).toContain("api_request_duration_milliseconds_sum");
    });
  });

  it("serves our own metrics", async () => {
    recordMongoCommand("users", "find", 3);
    recordRedisCommand("get", 0.2);

    const { text } = await request(app)
      .get("/stats/metrics")
      .auth(USERNAME, PASSWORD)
      .expect(200);

    expect(text).toMatch(/^nodejs_eventloop_lag_p99_seconds [\d.e-]+$/m);
    expect(text).toContain(
      'api_mongodb_command_duration_seconds_bucket{le="0.005",collection="users",command="find"} 1',
    );
    expect(text).toContain(
      'api_redis_command_duration_seconds_bucket{le="0.001",command="get"} 1',
    );
  });
});
