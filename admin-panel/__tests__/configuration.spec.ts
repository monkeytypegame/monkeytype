import { describe, expect, it } from "vitest";
import {
  buildPatch,
  FormSchema,
  getChanges,
  getDefaultValue,
  searchSchema,
} from "../src/lib/configuration";

describe("configuration", () => {
  it("only finds what changed, a list as a whole", () => {
    const before = { a: 1, b: { c: true, d: [1, 2] }, e: [{ f: 1 }] };
    const after = { a: 1, b: { c: false, d: [1, 2] }, e: [{ f: 2 }] };

    expect(getChanges(before, after)).toEqual([
      { field: "b.c", from: true, to: false },
      { field: "e", from: [{ f: 1 }], to: [{ f: 2 }] },
    ]);
    expect(getChanges(before, before)).toEqual([]);
  });

  it("builds an object from paths", () => {
    expect(
      buildPatch([
        ["maintenance", true],
        ["users.signUp", false],
        ["users.inbox.enabled", false],
      ]),
    ).toEqual({
      maintenance: true,
      users: { signUp: false, inbox: { enabled: false } },
    });
  });

  it("searches fields, also by their group, hint and key", () => {
    const signUp = { type: "boolean", label: "Sign Up" } as const;
    const enabled = { type: "boolean", label: "Enabled" } as const;
    const rules = {
      type: "array",
      label: "Rules",
      items: {
        type: "object",
        fields: { language: { type: "string", label: "Language" } },
      },
    } as const;
    const schema: FormSchema = {
      type: "object",
      label: "Server",
      fields: {
        users: {
          type: "object",
          label: "Users",
          fields: {
            signUp,
            inbox: { type: "object", label: "Mail", fields: { enabled } },
          },
        },
        daily: { type: "object", label: "Daily", fields: { enabled, rules } },
        slow: { type: "number", label: "Slowdown", hint: "in seconds" },
      },
    };
    const search = (text: string): string[] => {
      const list = (it: FormSchema | null, path: string): string[] =>
        it?.fields === undefined
          ? [path]
          : Object.entries(it.fields).flatMap(([key, field]) =>
              list(field, `${path}.${key}`),
            );
      const found = searchSchema(schema, text);
      return found === null ? [] : list(found, "");
    };

    expect(searchSchema(schema, "")).toEqual(schema);
    expect(search("SIGN up")).toEqual([".users.signUp"]);
    expect(search("signup")).toEqual([".users.signUp"]);
    expect(search("users")).toEqual([".users.signUp", ".users.inbox.enabled"]);
    expect(search("enabled mail")).toEqual([".users.inbox.enabled"]);
    expect(search("seconds")).toEqual([".slow"]);
    expect(search("language")).toEqual([".daily.rules"]);
    expect(search("mail language")).toEqual([]);
  });

  it("creates an empty list entry", () => {
    expect(
      getDefaultValue({
        type: "object",
        fields: {
          name: { type: "string" },
          max: { type: "number", min: 5 },
          on: { type: "boolean" },
          list: { type: "array", items: { type: "number" } },
        },
      }),
    ).toEqual({ name: "", max: 5, on: false, list: [] });
  });
});
