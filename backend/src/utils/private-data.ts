import { isIPv6 } from "node:net";
import { hasAdminLevel } from "@monkeytype/schemas/admin";
import { Context } from "../middlewares/context";

/**
 * Only owners of the admin panel get to see what identifies a person.
 * Lower levels get it replaced before it leaves the server.
 */

export const HIDDEN = "[hidden]";

const PRIVATE_FIELDS = new Set(["email", "ip", "ips", "agent", "device"]);

// also in an url, where @ is %40. Only starts at the start of a word, because
// trying every letter of a long text takes seconds.
const EMAIL =
  /(?<![^\s@"'<>(),;:=&?/\\])[^\s@"'<>(),;:=&?/\\]+(?:@|%40)[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;
const IPV4 = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.]*\d)/g;
const MAYBE_IPV6 = /(?<![\w:])[\da-f:]*:[\da-f:]+/gi;

export const canSeePrivateData = ({ admin }: Context): boolean =>
  admin !== undefined && hasAdminLevel(admin.level, "owner");

/** Hides emails, ip addresses and devices, also inside of texts. */
export function hidePrivateData<T>(ctx: Context, data: T): T {
  return canSeePrivateData(ctx) ? data : (hide(data) as T);
}

function hide(value: unknown): unknown {
  if (typeof value === "string") {
    return value
      .replace(EMAIL, HIDDEN)
      .replace(IPV4, HIDDEN)
      .replace(MAYBE_IPV6, (it) => (isIPv6(it) ? HIDDEN : it));
  }
  if (Array.isArray(value)) return value.map(hide);
  if (typeof value !== "object" || value === null) return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, it]) => [
      key,
      PRIVATE_FIELDS.has(key.toLowerCase()) && it !== undefined && it !== null
        ? HIDDEN
        : hide(it),
    ]),
  );
}
