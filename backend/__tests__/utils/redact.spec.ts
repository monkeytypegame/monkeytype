import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { ObjectId } from "mongodb";
import { redact, redactText } from "../../src/utils/redact";
import * as Db from "../../src/init/db";
import { addLog } from "../../src/dal/logs";

const JWT = `eyJhbGciOiJSUzI1NiJ9.${"eyJzdWIiOiIxMjMifQ"}.c2lnbmF0dXJl-_x`;
const APE_KEY = Buffer.from(
  `6a3afa2a61e093d47b520d71.${"aB3-".repeat(8)}`,
).toString("base64url");
const ADMIN_TOKEN = `mtadmin_${"aB3-_".repeat(8)}`;
const GITHUB_TOKEN = `github_pat_${"aB3_".repeat(8)}`;
const DB_URI = `mongodb://panel:${"pa@ss/w0rd"}@mongo:27017`;
const PASSWORD = 'hun"ter\\2 secret';

describe("redact", () => {
  it.each([
    ["bearer header", `failed for Bearer ${JWT}`],
    ["ape key header", `failed for ApeKey ${APE_KEY}`],
    ["lowercase header", `authorization=bearer ${JWT}`],
    ["bare token", `token ${JWT} is invalid`],
    ["token in a url", `/users?t=${JWT}&x=1`],
    ["bare ape key", `key ${APE_KEY} is invalid`],
    ["admin session header", `failed for AdminSession ${ADMIN_TOKEN}`],
    ["bare admin invite", `invite ${ADMIN_TOKEN} is invalid`],
    ["github token", `token ${GITHUB_TOKEN} is invalid`],
    ["json", JSON.stringify({ a: 1, newPassword: PASSWORD, b: 2 })],
    ["nested json", JSON.stringify({ body: JSON.stringify({ token: JWT }) })],
    ["inspected object", `{ password: 'secret', b: 2 }`],
    ["cut off json", `{"newPassword":"secr`],
  ])("should remove secrets from text: %s", (_name, text) => {
    const result = redactText(text);

    expect(result).toContain("[removed]");
    for (const secret of [
      JWT,
      JWT.slice(0, 20),
      APE_KEY,
      ADMIN_TOKEN.slice(0, 20),
      GITHUB_TOKEN.slice(0, 20),
      "secr",
      "ter",
    ]) {
      expect(result).not.toContain(secret);
    }
  });

  it("should remove the whole password from a connection string", () => {
    expect(redactText(`Invalid connection string "${DB_URI}"`)).toBe(
      'Invalid connection string "mongodb://panel:[removed]@mongo:27017"',
    );
  });

  it("should remove a password from json inside of json", () => {
    const text = JSON.stringify({
      body: JSON.stringify({ newPassword: "secret", other: "kept" }),
    });
    const result = redactText(text);

    expect(result).not.toContain("secret");
    expect(result).toContain("kept");
  });

  it("should remove a token that was cut off", () => {
    expect(redactText(`Bearer ${JWT.slice(0, 30)}`)).toBe("Bearer [removed]");
    expect(redactText(JWT.slice(0, 30))).toBe("[removed]");
  });

  it.each([
    "ApeKey not found",
    "This endpoint does not accept ApeKeys",
    "Token expired - please login again",
    "user_created\tlfwS0CsGT0d4sg6eiovWxOvHLdo1\tbob bob@example.com",
    "Error: Unauthorized\t401 GET /users ip=127.0.0.1 client=26.12.31",
    "PATCH /ape-keys/6a3afa2a61e093d47b520d71",
    '{"tokenType":"Bearer","passwordless":"yes"}',
  ])("should not change %s", (text) => {
    expect(redactText(text)).toBe(text);
  });

  it("should redact objects without changing other values", () => {
    const id = new ObjectId();
    const date = new Date();
    const input = {
      id,
      date,
      wpm: 100,
      nothing: null,
      list: [1, `Bearer ${JWT}`],
      nested: { newPassword: "secret", Authorization: ["secret"] },
    };
    const copy = structuredClone({ ...input, id: undefined });

    const result = redact(input);

    expect(result).toEqual({
      id,
      date,
      wpm: 100,
      nothing: null,
      list: [1, "Bearer [removed]"],
      nested: { newPassword: "[removed]", Authorization: "[removed]" },
    });
    expect(result.id).toBe(id);
    expect({ ...input, id: undefined }).toEqual(copy);
  });

  it("should be fast on long text", () => {
    const start = performance.now();
    for (const part of [
      "eyJ",
      "MMMM",
      'password":"\\',
      "Bearer ",
      'token\\"',
    ]) {
      redactText(part.repeat(20_000));
    }
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe("logs", () => {
  const folder = mkdtempSync(join(tmpdir(), "monkeytype-logs-"));

  beforeAll(() => vi.stubEnv("LOG_FOLDER_PATH", folder));
  afterAll(() => {
    vi.unstubAllEnvs();
    rmSync(folder, { recursive: true });
  });

  it("should not write secrets to the log file or the console", async () => {
    const { default: Logger } = await vi.importActual<
      typeof import("../../src/utils/logger")
    >("../../src/utils/logger");
    // winston skips console.log and writes to this stream
    const { _stdout } = console as unknown as { _stdout: NodeJS.WriteStream };
    const stdout = vi.spyOn(_stdout, "write").mockReturnValue(true);

    Logger.error(`failed for Bearer ${JWT}`);
    Logger.info(`failed for ApeKey ${APE_KEY}`);

    const file = await vi.waitFor(() => {
      const text = readFileSync(join(folder, "combined.log"), "utf8");
      expect(text.match(/\[removed\]/g)).toHaveLength(2);
      return text;
    });
    const written = stdout.mock.calls.map((it) => String(it[0])).join("");
    stdout.mockRestore();

    expect(written).toContain("[removed]");
    for (const secret of [JWT, APE_KEY]) {
      expect(file).not.toContain(secret);
      expect(written).not.toContain(secret);
    }
  });

  it("should not store secrets in the database", async () => {
    const insertOne = vi.fn();
    const collection = vi
      .spyOn(Db, "collection")
      .mockReturnValue({ insertOne } as any);

    await addLog("test", { newPassword: "secret", wpm: 1 }, "uid");
    await addLog("test", `Bearer ${JWT}`, "uid");
    collection.mockRestore();

    expect(
      insertOne.mock.calls.map((it) => (it[0] as { message: unknown }).message),
    ).toEqual([{ newPassword: "[removed]", wpm: 1 }, "Bearer [removed]"]);
  });
});
