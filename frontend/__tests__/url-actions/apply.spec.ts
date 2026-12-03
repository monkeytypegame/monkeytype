import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import * as Notifications from "../../src/ts/states/notifications";
import { applyUrlActions } from "../../src/ts/url-actions/apply";
import { customThemeAction } from "../../src/ts/url-actions/actions/custom-theme";
import { testSettingsAction } from "../../src/ts/url-actions/actions/test-settings";

vi.mock("../../src/ts/url-actions/actions/custom-theme", () => ({
  customThemeAction: {
    in: "search",
    param: "customTheme",
    failure: "Failed customTheme",
    encoding: "plain",
    schema: z.string(),
    apply: vi.fn(),
  },
}));
vi.mock("../../src/ts/url-actions/actions/test-settings", () => ({
  testSettingsAction: {
    in: "search",
    param: "testSettings",
    failure: "Failed testSettings",
    encoding: "plain",
    schema: z.string(),
    apply: vi.fn(),
  },
}));

const applyCustomTheme = vi.mocked(customThemeAction.apply);
const applyTestSettings = vi.mocked(testSettingsAction.apply);

describe("applyUrlActions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function location(
    searchStr: string,
    hash = "",
  ): Parameters<typeof applyUrlActions>[0] {
    return {
      search: Object.fromEntries(new URLSearchParams(searchStr)),
      searchStr,
      hash,
    };
  }

  it("returns undefined without actions", () => {
    expect(applyUrlActions(location("?foo=1", "top"))).toBeUndefined();
  });

  it("drops the action params and keeps the rest", () => {
    const rest = applyUrlActions(location("?testSettings=abc&foo=1", "top"));

    expect(rest).toEqual({ search: { foo: "1" }, hash: "top" });
    expect(applyTestSettings).toHaveBeenCalledWith("abc");
  });

  it("reads values from the raw search, keeping their +", () => {
    applyUrlActions(location("?customTheme=a+b%2Fc"));

    expect(applyCustomTheme).toHaveBeenCalledWith("a+b/c");
  });

  it("keeps the = padding of base64 values", () => {
    applyUrlActions(location("?customTheme=YQ==&foo=1"));

    expect(applyCustomTheme).toHaveBeenCalledWith("YQ==");
  });

  it("applies the actions in table order, each once the one before is done", async () => {
    const calls: string[] = [];
    let finishTestSettings = (): void => undefined;
    applyTestSettings.mockImplementation(
      async () =>
        new Promise<void>((resolve) => {
          calls.push("testSettings");
          finishTestSettings = resolve;
        }),
    );
    applyCustomTheme.mockImplementation(() => {
      calls.push("customTheme");
    });

    applyUrlActions(location("?testSettings=y&customTheme=z"));
    await vi.waitFor(() =>
      expect(calls).toEqual(["customTheme", "testSettings"]),
    );
    finishTestSettings();
  });

  it("shows the failure of an action that throws, then applies the next", async () => {
    const showError = vi
      .spyOn(Notifications, "showErrorNotification")
      .mockImplementation(() => 0);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    applyCustomTheme.mockImplementation(() => {
      throw new Error("nope");
    });
    applyTestSettings.mockRejectedValue(new Error("later"));

    applyUrlActions(location("?customTheme=a&testSettings=b"));

    await vi.waitFor(() => expect(showError).toHaveBeenCalledTimes(2));
    expect(showError.mock.calls.map(([message]) => message)).toEqual([
      "Failed customTheme: nope",
      "Failed testSettings: later",
    ]);
  });

  it("shows an invalid url for params the schema rejects, without applying", async () => {
    const showError = vi
      .spyOn(Notifications, "showErrorNotification")
      .mockImplementation(() => 0);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(testSettingsAction.schema, "safeParse").mockReturnValue(
      z.number().safeParse("x") as never,
    );

    applyUrlActions(location("?testSettings=x"));

    await vi.waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        'Invalid testSettings url: "testSettings" Expected number, received string',
      ),
    );
    expect(applyTestSettings).not.toHaveBeenCalled();
  });
});
