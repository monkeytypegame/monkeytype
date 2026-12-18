// copied from monkeytype-tribe's src/utils/config-hash.ts: change both together
/**
 * A short hash of a room config, sent with each result in place of the whole
 * config: the server compares it with its hash of the room's. Copied to the
 * client (frontend/src/ts/tribe/config-hash.ts): change both together, or
 * every result fails the check.
 *
 * Object key order and undefined values are ignored, and arrays count as
 * sets, except customText.text, whose words must match in order.
 */

// arrays compared in order; every other array is a set
const ORDERED_ARRAYS = new Set(["customText.text"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// a canonical form: the same string for configs the server counts as equal
function canonical(value: unknown, path: string): string {
  if (Array.isArray(value)) {
    const members = value.map((member) => canonical(member, path));
    const ordered = ORDERED_ARRAYS.has(path)
      ? members
      : members.toSorted(compare);
    return `[${ordered.join(",")}]`;
  }
  if (isPlainObject(value)) {
    const entries = Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .toSorted(compare)
      .map((key) => {
        const child = path === "" ? key : `${path}.${key}`;
        return `${JSON.stringify(key)}:${canonical(value[key], child)}`;
      });
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

// cyrb53: a fast 53 bit string hash, enough to tell configs apart
function cyrb53(text: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

export function hashConfig(config: object): number {
  return cyrb53(canonical(config, ""));
}
