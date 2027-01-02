import { describe, it, expect, beforeEach, vi } from "vitest";
import { createEffect, createMemo, createRoot, on } from "solid-js";
import type * as CustomTextModule from "../../../src/ts/test/engine/custom-text";

describe("test/engine/custom-text.ts", () => {
  let CustomText: typeof CustomTextModule;

  // The module holds module-level LocalStorageWithSchema instances with
  // in-memory caches, so re-import the module for a clean state per test.
  beforeEach(async () => {
    localStorage.clear();
    vi.resetModules();
    CustomText = await import("../../../src/ts/test/engine/custom-text");
  });

  // the saved texts load from local storage on import
  async function reload(): Promise<void> {
    vi.resetModules();
    CustomText = await import("../../../src/ts/test/engine/custom-text");
  }

  describe("setSettings", () => {
    it("sets the limit to a new text's length, keeping the limit mode", () => {
      CustomText.setCustomTextSettings({
        limit: { mode: "section", value: 3 },
      });
      CustomText.setCustomTextSettings({ text: ["a", "b"], mode: "shuffle" });

      expect(CustomText.getCustomTextSettings().limit).toStrictEqual({
        mode: "section",
        value: 2,
      });
    });

    it("takes the limit it's given, whatever else it sets", () => {
      CustomText.setCustomTextSettings({
        limit: { mode: "time", value: 30 },
        text: ["a", "b"],
        mode: "random",
      });

      expect(CustomText.getCustomTextSettings()).toMatchObject({
        text: ["a", "b"],
        mode: "random",
        limit: { mode: "time", value: 30 },
      });
    });

    it("persists the settings", async () => {
      CustomText.setCustomTextSettings({
        text: ["a", "b"],
        pipeDelimiter: true,
      });
      vi.resetModules();
      CustomText = await import("../../../src/ts/test/engine/custom-text");

      expect(CustomText.getCustomTextSettings()).toMatchObject({
        text: ["a", "b"],
        pipeDelimiter: true,
      });
    });

    it("clears the savedCustomText on a text written without one", () => {
      CustomText.setCustomTextSettings({
        text: ["a"],
        savedCustomText: { name: "foo", isLong: true },
      });
      expect(CustomText.getSavedCustomText()).toStrictEqual({
        name: "foo",
        isLong: true,
      });

      CustomText.setCustomTextSettings({ text: ["b"] });
      expect(CustomText.getSavedCustomText()).toBeUndefined();
    });

    it("keeps the savedCustomText on a write without a text", () => {
      CustomText.setCustomTextSettings({
        text: ["a"],
        savedCustomText: { name: "foo", isLong: true },
      });
      CustomText.setCustomTextSettings({ limit: { value: 5 } });

      expect(CustomText.getSavedCustomText()?.name).toBe("foo");
    });

    it("signals every settings write, unless told not to restart", () => {
      let writes = 0;
      const dispose = createRoot((dispose) => {
        createEffect(
          on(CustomText.trackCustomTextChange, () => writes++, { defer: true }),
        );
        return dispose;
      });
      CustomText.setCustomTextSettings({ text: ["a"] });
      CustomText.setCustomTextSettings({ text: ["a"] });
      expect(writes).toBe(2);

      CustomText.setCustomTextSettings({ text: ["b"] }, { restart: false });
      CustomText.setCustomTextSettings({ savedCustomText: undefined });
      expect(writes).toBe(2);
      expect(CustomText.getCustomTextSettings().text).toStrictEqual(["b"]);
      dispose();
    });

    it("doesn't overwrite a field passed as undefined", () => {
      CustomText.setCustomTextSettings({ pipeDelimiter: true });
      CustomText.setCustomTextSettings({
        pipeDelimiter: undefined,
        text: ["a"],
      });

      expect(CustomText.getCustomTextSettings().pipeDelimiter).toBe(true);
    });

    it("clears the savedCustomText when its saved text is deleted", () => {
      CustomText.setCustomText("foo", "a", true);
      CustomText.setCustomTextSettings({
        text: ["a"],
        savedCustomText: { name: "foo", isLong: true },
      });
      CustomText.deleteCustomText("foo", false);
      expect(CustomText.getSavedCustomText()?.name).toBe("foo");

      CustomText.deleteCustomText("foo", true);
      expect(CustomText.getSavedCustomText()).toBeUndefined();
    });
  });

  describe("saved texts", () => {
    it("are reactive", () => {
      createRoot((dispose) => {
        const names = createMemo(() => CustomText.getCustomTextNames(true));
        const progress = createMemo(() =>
          names().map((name) => CustomText.getCustomTextLongProgress(name)),
        );
        CustomText.setCustomText("bar", "a b c", true);
        expect(names()).toStrictEqual(["bar"]);
        CustomText.setCustomTextLongProgress("bar", 2);
        expect(progress()).toStrictEqual([2]);
        CustomText.deleteCustomText("bar", true);
        expect(names()).toStrictEqual([]);
        dispose();
      });
    });
  });

  describe("setCustomText / getCustomText", () => {
    it("should store and retrieve short custom text", () => {
      expect(CustomText.setCustomText("foo", "hello world")).toBe(true);
      expect(CustomText.getCustomText("foo")).toStrictEqual(["hello", "world"]);
    });

    it("should join string arrays into a single text", () => {
      CustomText.setCustomText("foo", ["a", "b", "c"]);
      expect(CustomText.getCustomText("foo")).toStrictEqual(["a", "b", "c"]);
    });

    it("should store short custom text with the unified object structure", () => {
      CustomText.setCustomText("foo", "hello world");
      expect(
        JSON.parse(localStorage.getItem("customText") ?? "null"),
      ).toStrictEqual({
        foo: { text: "hello world", isPipeDelimiter: false },
      });
    });

    it("should store long custom text with initial progress 0", () => {
      expect(CustomText.setCustomText("bar", "long text", true)).toBe(true);
      expect(CustomText.getCustomText("bar", true)).toStrictEqual([
        "long",
        "text",
      ]);
      expect(
        JSON.parse(localStorage.getItem("customTextLong") ?? "null"),
      ).toStrictEqual({
        bar: { text: "long text", progress: 0, isPipeDelimiter: false },
      });
    });

    it("should store short and long custom texts separately", () => {
      CustomText.setCustomText("same", "short text");
      CustomText.setCustomText("same", "long text", true);

      expect(CustomText.getCustomText("same")).toStrictEqual(["short", "text"]);
      expect(CustomText.getCustomText("same", true)).toStrictEqual([
        "long",
        "text",
      ]);
      expect(CustomText.getCustomTextNames(false)).toStrictEqual(["same"]);
      expect(CustomText.getCustomTextNames(true)).toStrictEqual(["same"]);
    });

    it("should throw when getting a custom text that does not exist", () => {
      expect(() => CustomText.getCustomText("missing")).toThrow(
        "Custom text missing not found",
      );
      expect(() => CustomText.getCustomText("missing", true)).toThrow(
        "Custom text missing not found",
      );
    });
  });

  describe("long custom text progress", () => {
    it("should default progress to 0", () => {
      CustomText.setCustomText("bar", "long text", true);
      expect(CustomText.getCustomTextLongProgress("bar")).toBe(0);
    });

    it("should update and persist progress", () => {
      CustomText.setCustomText("bar", "a b c d", true);
      CustomText.setCustomTextLongProgress("bar", 2);
      expect(CustomText.getCustomTextLongProgress("bar")).toBe(2);
      expect(
        JSON.parse(localStorage.getItem("customTextLong") ?? "null"),
      ).toStrictEqual({
        bar: { text: "a b c d", progress: 2, isPipeDelimiter: false },
      });
    });

    it("should read progress back from localStorage", async () => {
      localStorage.setItem(
        "customTextLong",
        JSON.stringify({ bar: { text: "a b c", progress: 7 } }),
      );
      vi.resetModules();
      CustomText = await import("../../../src/ts/test/engine/custom-text");

      expect(CustomText.getCustomTextLongProgress("bar")).toBe(7);
    });

    it("should throw when the custom text does not exist", () => {
      expect(() => CustomText.getCustomTextLongProgress("missing")).toThrow(
        "Custom text not found",
      );
      expect(() => CustomText.setCustomTextLongProgress("missing", 1)).toThrow(
        "Custom text not found",
      );
    });
  });

  describe("deleteCustomText / getCustomTextNames", () => {
    it("should delete short custom text", () => {
      CustomText.setCustomText("foo", "hello");
      CustomText.deleteCustomText("foo", false);
      expect(CustomText.getCustomTextNames(false)).toStrictEqual([]);
      expect(() => CustomText.getCustomText("foo")).toThrow(
        "Custom text foo not found",
      );
    });

    it("should delete long custom text", () => {
      CustomText.setCustomText("bar", "hello", true);
      CustomText.deleteCustomText("bar", true);
      expect(CustomText.getCustomTextNames(true)).toStrictEqual([]);
      expect(() => CustomText.getCustomText("bar", true)).toThrow(
        "Custom text bar not found",
      );
    });

    it("should only delete from the matching store", () => {
      CustomText.setCustomText("same", "short text");
      CustomText.setCustomText("same", "long text", true);

      CustomText.deleteCustomText("same", false);
      expect(CustomText.getCustomTextNames(false)).toStrictEqual([]);
      expect(CustomText.getCustomTextNames(true)).toStrictEqual(["same"]);
    });
  });

  describe("pipe delimiter", () => {
    it("should keep pipes in stored text and read it back as sections", () => {
      expect(CustomText.setCustomText("t", "a|b c d|e", false, true)).toBe(
        true,
      );

      expect(
        JSON.parse(localStorage.getItem("customText") ?? "null"),
      ).toStrictEqual({ t: { text: "a|b c d|e", isPipeDelimiter: true } });

      expect(CustomText.getCustomText("t")).toStrictEqual(["a", "b c d", "e"]);
      expect(CustomText.getCustomTextIsPipeDelimiter("t")).toBe(true);
    });

    it("should join word arrays with pipes when saving with the flag", () => {
      expect(
        CustomText.setCustomText("t", ["a", "b c d", "e"], false, true),
      ).toBe(true);

      expect(CustomText.getCustomText("t")).toStrictEqual(["a", "b c d", "e"]);
      expect(CustomText.getCustomTextIsPipeDelimiter("t")).toBe(true);
    });

    it("should keep pipes in stored long text and track progress per section", () => {
      CustomText.setCustomText("t", "a|b c d|e", true, true);
      expect(CustomText.getCustomText("t", true)).toStrictEqual([
        "a",
        "b c d",
        "e",
      ]);

      CustomText.setCustomTextLongProgress("t", 1);
      const text = CustomText.getCustomText("t", true).slice(
        CustomText.getCustomTextLongProgress("t"),
      );
      expect(text).toStrictEqual(["b c d", "e"]);
      expect(CustomText.getCustomTextIsPipeDelimiter("t", true)).toBe(true);
    });

    it("should default isPipeDelimiter to false for legacy entries", async () => {
      localStorage.setItem(
        "customText",
        JSON.stringify({ t: { text: "a|b c d|e" } }),
      );
      vi.resetModules();
      CustomText = await import("../../../src/ts/test/engine/custom-text");

      expect(CustomText.getCustomTextIsPipeDelimiter("t")).toBe(false);
      // without the flag, pipes are just characters inside words
      expect(CustomText.getCustomText("t")).toStrictEqual(["a|b", "c", "d|e"]);
    });

    it("should keep the flag when migrating mixed legacy entries", async () => {
      localStorage.setItem(
        "customText",
        JSON.stringify({
          legacy: "old text",
          pipe: { text: "a|b c d|e", isPipeDelimiter: true },
        }),
      );
      vi.resetModules();
      CustomText = await import("../../../src/ts/test/engine/custom-text");

      expect(CustomText.getCustomText("legacy")).toStrictEqual(["old", "text"]);
      expect(CustomText.getCustomTextIsPipeDelimiter("legacy")).toBe(false);
      expect(CustomText.getCustomText("pipe")).toStrictEqual([
        "a",
        "b c d",
        "e",
      ]);
      expect(CustomText.getCustomTextIsPipeDelimiter("pipe")).toBe(true);
    });
  });

  describe("migration to the unified schema", () => {
    it("should migrate old short custom text (string values) to objects", async () => {
      localStorage.setItem(
        "customText",
        JSON.stringify({ old: "old text", other: "x y z" }),
      );
      await reload();

      expect(CustomText.getCustomText("old")).toStrictEqual(["old", "text"]);
      expect(CustomText.getCustomText("other")).toStrictEqual(["x", "y", "z"]);
      expect(CustomText.getCustomTextNames(false)).toStrictEqual([
        "old",
        "other",
      ]);

      // migrated value written back to localStorage
      expect(
        JSON.parse(localStorage.getItem("customText") ?? "null"),
      ).toStrictEqual({
        old: { text: "old text", isPipeDelimiter: false },
        other: { text: "x y z", isPipeDelimiter: false },
      });
    });

    it("should keep progress when migrating old long custom text", async () => {
      localStorage.setItem(
        "customTextLong",
        JSON.stringify({ old: { text: "a b c", progress: 2 } }),
      );
      await reload();

      expect(CustomText.getCustomText("old", true)).toStrictEqual([
        "a",
        "b",
        "c",
      ]);
      expect(CustomText.getCustomTextLongProgress("old")).toBe(2);
    });

    it("should ignore invalid entries during migration", async () => {
      localStorage.setItem(
        "customText",
        JSON.stringify({
          good: "hello",
          badNumber: 42,
          badObject: { unrelated: true },
        }),
      );
      await reload();

      expect(CustomText.getCustomTextNames(false)).toStrictEqual(["good"]);
      expect(CustomText.getCustomText("good")).toStrictEqual(["hello"]);
    });

    it("should fall back to empty for non-object old data", async () => {
      localStorage.setItem(
        "customText",
        JSON.stringify(["not", "an", "object"]),
      );
      await reload();
      expect(CustomText.getCustomTextNames(false)).toStrictEqual([]);
    });

    it("should round-trip migrated entries through setCustomText", async () => {
      localStorage.setItem("customText", JSON.stringify({ old: "old text" }));
      await reload();

      // trigger migration
      expect(CustomText.getCustomText("old")).toStrictEqual(["old", "text"]);

      // update must work on the migrated structure
      CustomText.setCustomText("old", "new text");
      expect(CustomText.getCustomText("old")).toStrictEqual(["new", "text"]);
    });
  });
});
