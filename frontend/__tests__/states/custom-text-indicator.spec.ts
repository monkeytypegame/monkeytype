import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  getCustomTextIndicator,
  setCustomTextIndicator,
} from "../../src/ts/states/core";
import * as CustomText from "../../src/ts/test/engine/custom-text";
import { restoreCustomTextIndicator } from "../../src/ts/test/engine/custom-text-indicator";

describe("custom text indicator", () => {
  beforeEach(() => {
    window.localStorage.clear();
    setCustomTextIndicator(undefined);
  });

  it("persists a long custom text so book mode survives a reload", () => {
    setCustomTextIndicator({ name: "book", isLong: true });

    expect(window.localStorage.getItem("customTextIndicator")).toBe(
      JSON.stringify({ name: "book", isLong: true }),
    );
  });

  it("does not persist regular custom texts", () => {
    setCustomTextIndicator({ name: "practice", isLong: false });

    expect(window.localStorage.getItem("customTextIndicator")).toBeNull();
  });

  it("clears the stored value when the indicator is removed", () => {
    setCustomTextIndicator({ name: "book", isLong: true });

    setCustomTextIndicator(undefined);

    expect(window.localStorage.getItem("customTextIndicator")).toBeNull();
  });

  it("reads the stored value on startup", async () => {
    window.localStorage.setItem(
      "customTextIndicator",
      JSON.stringify({ name: "book", isLong: true }),
    );
    vi.resetModules();

    const core = await import("../../src/ts/states/core");

    expect(core.getCustomTextIndicator()).toEqual({
      name: "book",
      isLong: true,
    });
  });

  it("drops a restored book mode when its text no longer exists", () => {
    setCustomTextIndicator({ name: "deleted", isLong: true });

    restoreCustomTextIndicator();

    expect(getCustomTextIndicator()).toBeUndefined();
    expect(window.localStorage.getItem("customTextIndicator")).toBeNull();
  });

  it("keeps a restored book mode when its text still exists", () => {
    CustomText.setCustomText("book", "one two three", true);
    setCustomTextIndicator({ name: "book", isLong: true });

    restoreCustomTextIndicator();

    expect(getCustomTextIndicator()).toEqual({ name: "book", isLong: true });
  });
});
