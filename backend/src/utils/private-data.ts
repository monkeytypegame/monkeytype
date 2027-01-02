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
// an ipv6 whose end is written as an ipv4
const IPV6_WITH_IPV4 = /(?:[\da-f]{0,4}:){2,7}(?:\d{1,3}\.){3}\d{1,3}/gi;
const WITH_COLONS = /(?<![\w:])[\w:]*:[\w:]+/g;
const MAX_IPV6_LENGTH = 45;

export const canSeePrivateData = ({ admin }: Context): boolean =>
  admin !== undefined && hasAdminLevel(admin.level, "owner");

/** Hides emails, ip addresses and devices, also inside of texts. */
export function hidePrivateData<T>(ctx: Context, data: T): T {
  return canSeePrivateData(ctx) ? data : (hide(data) as T);
}

/** Also behind a label and in front of a colon, like `ip:2001:db8::1:` */
function hideIPv6(text: string): string {
  const end = text.endsWith(":") && !text.endsWith("::") ? -1 : text.length;
  const address = text.slice(0, end);
  for (
    let start = Math.max(0, address.length - MAX_IPV6_LENGTH);
    start < address.length;
    start++
  ) {
    const isStart = start === 0 || address[start - 1] === ":";
    if (isStart && isIPv6(address.slice(start))) {
      return address.slice(0, start) + HIDDEN + text.slice(address.length);
    }
  }
  return text;
}

function hide(value: unknown): unknown {
  if (typeof value === "string") {
    return value
      .replace(EMAIL, HIDDEN)
      .replace(IPV6_WITH_IPV4, hideIPv6)
      .replace(IPV4, HIDDEN)
      .replace(WITH_COLONS, hideIPv6);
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
