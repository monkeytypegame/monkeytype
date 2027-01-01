import type { AuditChange } from "@monkeytype/contracts/admin";

type Nested = { [key: string]: unknown };

export type FormSchema = {
  type: "object" | "array" | "number" | "boolean" | "string";
  label?: string;
  hint?: string;
  min?: number;
  fields?: Record<string, FormSchema>;
  items?: FormSchema;
};

/** Every value that isn't an object. Lists count as one value. */
function flatten(value: unknown, path = ""): [string, unknown][] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return [[path, value]];
  }
  return Object.entries(value).flatMap(([key, it]) =>
    flatten(it, path === "" ? key : `${path}.${key}`),
  );
}

export function getChanges(before: object, after: object): AuditChange[] {
  const old = new Map(flatten(before));
  return flatten(after)
    .filter(
      ([path, to]) => JSON.stringify(old.get(path)) !== JSON.stringify(to),
    )
    .map(([field, to]) => ({ field, from: old.get(field), to }));
}

/** An object with only the given values, like `{ users: { signUp: true } }`. */
export function buildPatch(values: [path: string, value: unknown][]): Nested {
  const patch: Nested = {};
  for (const [path, value] of values) {
    const keys = path.split(".");
    const last = keys.pop() as string;
    let target = patch;
    for (const key of keys) {
      target[key] ??= {};
      target = target[key] as Nested;
    }
    target[last] = value;
  }
  return patch;
}

/**
 * Only the fields that have every word of the search in their name, hint or
 * key, or in those of a group they are in. Lists are kept as a whole.
 * @returns null if nothing matches
 */
export function searchSchema(
  schema: FormSchema,
  search: string,
): FormSchema | null {
  return filterSchema(schema, search.toLowerCase().split(/\s+/), "");
}

function filterSchema(
  schema: FormSchema,
  words: string[],
  parents: string,
): FormSchema | null {
  const text = `${parents} ${getText(schema)}`.toLowerCase();
  if (schema.type !== "object") {
    const all = `${text} ${getListText(schema)}`.toLowerCase();
    return words.every((it) => all.includes(it)) ? schema : null;
  }

  const fields = Object.entries(schema.fields ?? {}).flatMap(([key, field]) => {
    const found = filterSchema(field, words, `${text} ${key}`);
    return found === null ? [] : [[key, found] as const];
  });
  return fields.length === 0
    ? null
    : { ...schema, fields: Object.fromEntries(fields) };
}

const getText = ({ label = "", hint = "" }: FormSchema): string =>
  `${label} ${hint}`;

function getListText({ items }: FormSchema): string {
  if (items === undefined) return "";
  const fields = Object.entries(items.fields ?? {});
  return [
    getText(items),
    getListText(items),
    ...fields.map(([key, it]) => `${key} ${getText(it)} ${getListText(it)}`),
  ].join(" ");
}

/** A new, empty entry for a list. */
export function getDefaultValue(schema: FormSchema): unknown {
  if (schema.type === "object") {
    return Object.fromEntries(
      Object.entries(schema.fields ?? {}).map(([key, it]) => [
        key,
        getDefaultValue(it),
      ]),
    );
  }
  if (schema.type === "array") return [];
  if (schema.type === "number") return schema.min ?? 0;
  return schema.type === "boolean" ? false : "";
}
