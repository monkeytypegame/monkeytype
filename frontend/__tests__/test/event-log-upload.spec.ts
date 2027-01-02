import { beforeEach, describe, expect, it, vi } from "vitest";
import { compressEventLog } from "@monkeytype/event-log/compress";
import type { EventLog } from "@monkeytype/schemas/event-log";
import type { CompletedEvent } from "@monkeytype/schemas/results";
import {
  getEventLogUpload,
  mayNeedEventLog,
} from "../../src/ts/test/event-log-upload";

const getConfiguration = vi.hoisted(() => vi.fn());
let configuration: PromiseWithResolvers<boolean>;

vi.mock("../../src/ts/ape/server-configuration", () => ({
  get: getConfiguration,
  get configurationPromise() {
    return configuration.promise;
  },
}));

vi.mock("@monkeytype/event-log/compress", () => ({
  compressEventLog: vi.fn().mockResolvedValue("MTEVENTLOG//test"),
}));

const config = {
  enabled: true,
  required: false,
  minWpm: 130,
  keys: ["time60", "words50"],
};

function result(overrides: Partial<CompletedEvent> = {}): CompletedEvent {
  return {
    mode: "time",
    mode2: "60",
    language: "english",
    wpm: 150,
    acc: 98,
    testDuration: 60,
    stopOnLetter: false,
    bailedOut: false,
    funbox: [],
    ...overrides,
  } as CompletedEvent;
}

describe("mayNeedEventLog", () => {
  it("needs it for the bot check, with or without a configuration", () => {
    const fast = result({ mode2: "15", testDuration: 15 });
    expect(mayNeedEventLog(fast, config)).toBe(true);
    expect(mayNeedEventLog(fast, undefined)).toBe(true);
  });

  it("needs it for results that may be saved with their event log", () => {
    const words = result({ mode: "words", mode2: "50" });
    expect(mayNeedEventLog(words, config)).toBe(true);
    expect(mayNeedEventLog(words, { ...config, enabled: false })).toBe(false);
    expect(mayNeedEventLog(words, undefined)).toBe(false);
  });

  it("doesn't need it for slow or long tests", () => {
    expect(mayNeedEventLog(result({ wpm: 100 }), config)).toBe(false);
    expect(
      mayNeedEventLog(result({ mode2: "900", testDuration: 900 }), config),
    ).toBe(false);
  });
});

describe("getEventLogUpload", () => {
  const log: EventLog = {
    version: 1,
    context: {
      targetWords: ["test"],
      mode: "words",
      mode2: "50",
      bailedOut: false,
      hasKorean: false,
    },
    events: [],
  };
  const words = result({ mode: "words", mode2: "50" });

  beforeEach(() => {
    configuration = Promise.withResolvers<boolean>();
    getConfiguration.mockReset();
    vi.mocked(compressEventLog).mockClear();
  });

  it.each([true, false])(
    "uses the configuration that arrives after the test (enabled: %s)",
    async (enabled) => {
      const upload = getEventLogUpload(words, log);
      expect(compressEventLog).not.toHaveBeenCalled();

      getConfiguration.mockReturnValue({
        results: { savedEventLog: { ...config, enabled } },
      });
      configuration.resolve(true);

      await expect(upload).resolves.toBe(
        enabled ? "MTEVENTLOG//test" : undefined,
      );
      if (enabled) {
        expect(compressEventLog).toHaveBeenCalledWith(log);
      } else {
        expect(compressEventLog).not.toHaveBeenCalled();
      }
    },
  );

  it("omits the saved event log if the configuration fetch fails", async () => {
    const error = new Error("Configuration unavailable");
    const consoleError = vi.spyOn(console, "error").mockReturnValue(undefined);
    try {
      const upload = getEventLogUpload(words, log);
      configuration.reject(error);
      await expect(upload).resolves.toBeUndefined();
      expect(consoleError).toHaveBeenCalledWith(expect.any(String), error);
      expect(compressEventLog).not.toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  it("compresses the bot check log without waiting for configuration", async () => {
    const fast = result({ mode2: "15", testDuration: 15 });
    await expect(getEventLogUpload(fast, log)).resolves.toBe(
      "MTEVENTLOG//test",
    );
  });
});
