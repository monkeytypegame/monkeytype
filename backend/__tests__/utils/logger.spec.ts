import { spawnSync } from "child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join, resolve } from "path";
import { afterAll, describe, expect, it } from "vitest";

describe("logger", () => {
  const folder = mkdtempSync(join(tmpdir(), "logger-"));
  afterAll(() => rmSync(folder, { recursive: true }));

  it("writes crashes to their own file, in the format of every other line", () => {
    const script = join(folder, "crash.mts");
    const logger = resolve(__dirname, "../../src/utils/logger.ts");
    writeFileSync(
      script,
      `const { default: Logger } = await import(${JSON.stringify(logger)});
      Logger.info("started");
      setTimeout(() => { throw new TypeError('boom {"password":"secret"}'); }, 50);`,
    );

    const { status } = spawnSync(
      resolve(__dirname, "../../node_modules/.bin/tsx"),
      [script],
      { env: { ...process.env, LOG_FOLDER_PATH: folder } },
    );

    expect(status).toBe(1);
    // the alert about crashes depends on this format
    expect(readFileSync(join(folder, "exceptions.log"), "utf8")).toMatch(
      /^\d{2}-[A-Z][a-z]{2}-\d{4} \d{2}:\d{2}:\d{2}\.\d{3}\terror: uncaughtException: boom \{"password":"\[removed\]"\}\nTypeError: boom .*\n\s+at /,
    );
    expect(readFileSync(join(folder, "combined.log"), "utf8")).toMatch(
      /^\S+ \S+\tinfo: started\n$/,
    );
  });
});
