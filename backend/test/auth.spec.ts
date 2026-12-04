import { describe, expect, it } from "vitest";
import { env as workerEnv } from "cloudflare:workers";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import worker from "../src/index";
import { verifyIdToken } from "../src/auth";
import { call, emulatorToken } from "./helpers";

const projectId = "beavertype";
const { publicKey, privateKey } = await generateKeyPair("RS256");
const keys = createLocalJWKSet({
  keys: [{ ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" }],
});
const now = Math.floor(Date.now() / 1000);

async function sign(
  claims: Record<string, unknown> = {},
  key = privateKey,
  exp = now + 3600,
): Promise<string> {
  return new SignJWT({ auth_time: now, email: "a@b.c", ...claims })
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(`https://securetoken.google.com/${projectId}`)
    .setAudience(projectId)
    .setSubject("uid1")
    .setIssuedAt(now)
    .setExpirationTime(exp)
    .sign(key);
}

describe("verifyIdToken (Google signed)", () => {
  const env = { FIREBASE_PROJECT_ID: projectId };

  it("accepts a valid token", async () => {
    const payload = await verifyIdToken(await sign(), env, keys);
    expect(payload.sub).toBe("uid1");
  });

  it("rejects a token signed by another key", async () => {
    const other = (await generateKeyPair("RS256")).privateKey;
    await expect(
      verifyIdToken(await sign({}, other), env, keys),
    ).rejects.toThrow("Invalid token");
  });

  it("rejects another project's token", async () => {
    const token = await sign();
    await expect(
      verifyIdToken(token, { FIREBASE_PROJECT_ID: "other" }, keys),
    ).rejects.toThrow("Invalid token");
  });

  it("rejects an expired token", async () => {
    await expect(
      verifyIdToken(await sign({}, privateKey, now - 10), env, keys),
    ).rejects.toThrow("Invalid token");
  });

  it("rejects unsigned tokens outside the emulator", async () => {
    const unsigned = emulatorToken("uid1", {
      iss: `https://securetoken.google.com/${projectId}`,
      aud: projectId,
    });
    await expect(verifyIdToken(unsigned, env, keys)).rejects.toThrow(
      "Invalid token",
    );
  });
});

describe("authenticate middleware", () => {
  it("rejects requests without a token", async () => {
    const res = await call("GET", "/users");
    expect(res.status).toBe(401);
  });

  it("rejects malformed tokens", async () => {
    const { app } = await import("../src/index");
    const { env } = await import("cloudflare:workers");
    const res = await app.request(
      "/users",
      { headers: { Authorization: "Bearer nope" } },
      env,
    );
    expect(res.status).toBe(401);
  });

  it("lets public endpoints through", async () => {
    const res = await call("GET", "/psas");
    expect(res.status).toBe(200);
  });

  it("passes the uid to handlers", async () => {
    const res = await call("GET", "/users", { uid: "nobody" });
    expect(res.status).toBe(404); // authenticated, but never signed up
  });
});

const ctx = {
  waitUntil: (): undefined => undefined,
  passThroughOnException: (): undefined => undefined,
  props: {},
} as unknown as ExecutionContext;

describe("same-origin /api prefix and Cloudflare Access compatibility", () => {
  it("handles /api and /api/ health checks", async () => {
    for (const path of ["/api", "/api/"]) {
      const res = await worker.fetch(
        new Request(`https://beavertype.com${path}`),
        workerEnv,
        ctx,
      );
      expect(res.status).toBe(200);
      expect(await res.json<unknown>()).toEqual({ message: "ok", data: null });
    }
  });

  it("routes /api/* GET requests with query params", async () => {
    const res = await worker.fetch(
      new Request(
        "https://beavertype.com/api/leaderboards?language=english&mode=time&mode2=15",
      ),
      workerEnv,
      ctx,
    );
    expect(res.status).toBe(200);
  });

  it("preserves method, JSON body, and Firebase Authorization on /api/* POST requests", async () => {
    const res = await worker.fetch(
      new Request("https://beavertype.com/api/users/signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${emulatorToken("api-user")}`,
        },
        body: JSON.stringify({ name: "api_user", captcha: "x" }),
      }),
      workerEnv,
      ctx,
    );
    expect(res.status).toBe(200);

    const getRes = await worker.fetch(
      new Request("https://beavertype.com/api/users", {
        headers: {
          Authorization: `Bearer ${emulatorToken("api-user")}`,
        },
      }),
      workerEnv,
      ctx,
    );
    expect(getRes.status).toBe(200);
  });

  it("leaves unprefixed routes and non-/api prefixes untouched", async () => {
    const okRes = await worker.fetch(
      new Request("http://localhost:5005/psas"),
      workerEnv,
      ctx,
    );
    expect(okRes.status).toBe(200);

    const notFound = await worker.fetch(
      new Request("https://beavertype.com/apipsas"),
      workerEnv,
      ctx,
    );
    expect(notFound.status).toBe(404);
  });

  it("ignores Cloudflare Access headers/cookies and validates Firebase Bearer token", async () => {
    const res = await worker.fetch(
      new Request("https://beavertype.com/api/users", {
        headers: {
          Authorization: `Bearer ${emulatorToken("cf-user")}`,
          Cookie: "CF_Authorization=eyJhbGciOiJSUzI1NiJ9.fake.sig",
          "Cf-Access-Jwt-Assertion": "eyJhbGciOiJSUzI1NiJ9.fake.sig",
          "Cf-Access-Authenticated-User-Email": "owner@beavertype.com",
        },
      }),
      workerEnv,
      ctx,
    );
    expect(res.status).toBe(404);
  });

  it("sets Access-Control-Allow-Credentials for allowed CORS origins (trimmed)", async () => {
    const customEnv = {
      ...workerEnv,
      CORS_ORIGINS: "https://beavertype.com, https://staging.beavertype.com",
    };
    const res = await worker.fetch(
      new Request("https://api.beavertype.com/psas", {
        headers: { Origin: "https://staging.beavertype.com" },
      }),
      customEnv,
      ctx,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(
      "https://staging.beavertype.com",
    );
    expect(res.headers.get("access-control-allow-credentials")).toBe("true");
  });

  it("omits CORS allow-origin for disallowed origins", async () => {
    const res = await worker.fetch(
      new Request("https://api.beavertype.com/psas", {
        headers: { Origin: "https://evil.example" },
      }),
      workerEnv,
      ctx,
    );
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});
