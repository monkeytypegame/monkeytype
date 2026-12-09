import { describe, expect, it } from "vitest";
import { describeSaveFailure } from "../../src/ts/test/result-save-failure";

describe("describeSaveFailure", () => {
  it("doesn't retry a missing event log, and asks to refresh", () => {
    expect(describeSaveFailure(464, "Event log required")).toEqual({
      canRetry: false,
      message:
        "Event log missing. Please refresh the page to download the new update. If the problem persists, please contact support.",
      opensBotDetectedHelp: false,
    });
  });

  it("doesn't retry an invalid event log", () => {
    expect(describeSaveFailure(463, "Event log invalid")).toEqual({
      canRetry: false,
      message:
        "Your test's event log failed validation, so this result couldn't be saved. If this keeps happening, please contact support.",
      opensBotDetectedHelp: true,
    });
  });

  it("doesn't retry the existing rejections", () => {
    for (const status of [460, 461, 463, 464, 465, 466]) {
      expect(describeSaveFailure(status, "x").canRetry).toBe(false);
    }
  });

  it("retries other failures with the server's message", () => {
    expect(describeSaveFailure(500, "Internal error")).toEqual({
      canRetry: true,
      message: "Internal error",
      opensBotDetectedHelp: false,
    });
  });

  it("opens the anticheat help questionnaire on an anticheat rejection", () => {
    for (const status of [460, 461, 464, 466]) {
      expect(describeSaveFailure(status, "x").opensBotDetectedHelp).toBe(false);
    }

    expect(
      describeSaveFailure(463, "Result data invalid").opensBotDetectedHelp,
    ).toBe(true);
    expect(
      describeSaveFailure(465, "Possible bot detected").opensBotDetectedHelp,
    ).toBe(true);
  });

  it("rewrites the old key data format message", () => {
    expect(describeSaveFailure(400, "Old key data format").message).toBe(
      "Old key data format. Please refresh the page to download the new update. If the problem persists, please contact support.",
    );
  });

  it("rewrites schema errors", () => {
    expect(
      describeSaveFailure(422, '"result.foo" is not allowed').message,
    ).toMatch(/^Looks like your result data is using an incorrect schema/);
  });
});
