// the tribe server refuses a room config over these (its
// src/schemas/config.ts): change both together
export const MAX_WORDS = 100_000;
export const MAX_TIME_SECONDS = 24 * 60 * 60;

const limits = {
  words: { max: MAX_WORDS, text: `${MAX_WORDS.toLocaleString()} words` },
  time: { max: MAX_TIME_SECONDS, text: "24 hours" },
};

type LimitedKey = keyof typeof limits;

function isLimitedKey(key: string): key is LimitedKey {
  return key in limits;
}

/** The tribe limit this setting's value is over, for players. */
export function getExceededLimit(
  key: string,
  value: unknown,
): string | undefined {
  if (!isLimitedKey(key) || typeof value !== "number") return undefined;
  return value > limits[key].max ? limits[key].text : undefined;
}

/** The value, lowered to the tribe limit if it's over. */
export function limitValue(key: LimitedKey, value: number): number {
  return Math.min(value, limits[key].max);
}
