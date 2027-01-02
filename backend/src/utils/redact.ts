/**
 * Safety net that removes secrets from anything we log or store as a log.
 * It can't know every secret, so never log them on purpose.
 */

const REMOVED = "[removed]";

const SECRET_FIELDS = [
  "authorization",
  "cookie",
  "set-cookie",
  "password",
  "newPassword",
  "currentPassword",
  "token",
  "idToken",
  "accessToken",
  "refreshToken",
  "apeKey",
  "tribeTicket",
  "tribeAdminTicket",
  "captcha",
  "secret",
];
const secretFields = new Set(SECRET_FIELDS.map((it) => it.toLowerCase()));
const fieldPattern = SECRET_FIELDS.join("|");

const PATTERNS: [RegExp, string][] = [
  // "password":"value" and password: 'value'
  [
    new RegExp(
      `(\\b(?:${fieldPattern})["']?\\s*:\\s*)(?:"(?:[^"\\\\]|\\\\.)*(?:"|$)|'(?:[^'\\\\]|\\\\.)*(?:'|$))`,
      "gi",
    ),
    `$1"${REMOVED}"`,
  ],
  // the same in json inside of json, \"password\":\"value\"
  [
    new RegExp(
      `(\\b(?:${fieldPattern})\\\\+"\\s*:\\s*\\\\+")[^"]*?(?=\\\\*(?:"|$))`,
      "gi",
    ),
    `$1${REMOVED}`,
  ],
  // authorization headers
  [/\b(Bearer|ApeKey|AdminSession|Basic) +[\w.~+/=-]{12,}/gi, `$1 ${REMOVED}`],
  // passwords in connection strings, which could contain an unescaped @ or /
  [
    /\b((?:mongodb(?:\+srv)?|rediss?):\/\/[^:@/\s]*:)[^\s"']*@/gi,
    `$1${REMOVED}@`,
  ],
  // admin panel sessions and invites
  [/\bmtadmin_[\w-]*/g, REMOVED],
  // github tokens, used to deploy
  [/\b(?:github_pat_|gh[a-z]_)\w+/g, REMOVED],
  // login tokens and tribe tickets (JWT), also if they were cut off
  [/(?<![A-Za-z0-9])eyJ[\w-]{8,}(?:\.[\w-]*){0,2}/g, REMOVED],
  // ApeKeys, base64url of `<24 hex characters>.<key>`
  [/(?<![\w-])(?:[MNOYZ][\w-]{3}){8}L[\w-]{20,}/g, REMOVED],
];

export function redactText(text: string): string {
  let result = text;
  for (const [pattern, replacement] of PATTERNS) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

/** Redacts all strings in a value, and everything in fields named like a secret. */
export function redact<T>(value: T): T {
  return redactValue(value) as T;
}

function redactValue(value: unknown): unknown {
  if (typeof value === "string") return redactText(value);
  if (Array.isArray(value)) return value.map(redactValue);
  if (!isPlainObject(value)) return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, it]) => [
      key,
      secretFields.has(key.toLowerCase()) && it !== undefined && it !== null
        ? REMOVED
        : redactValue(it),
    ]),
  );
}

// leaves dates, ObjectIds etc. alone
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}
