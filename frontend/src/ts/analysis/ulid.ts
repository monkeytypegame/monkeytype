const CROCKFORD_BASE32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const TIME_LENGTH = 10;
const RANDOM_LENGTH = 16;

let lastTimestamp = -1;
const lastRandomChars = new Array<number>(RANDOM_LENGTH).fill(0);

function randomIndices(): number[] {
  const indices = new Array<number>(RANDOM_LENGTH);
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(RANDOM_LENGTH);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < RANDOM_LENGTH; i++) {
      indices[i] = (bytes[i] ?? 0) & 31;
    }
  } else {
    for (let i = 0; i < RANDOM_LENGTH; i++) {
      indices[i] = Math.floor(Math.random() * 32);
    }
  }
  return indices;
}

function incrementRandomIndices(indices: number[]): void {
  for (let i = RANDOM_LENGTH - 1; i >= 0; i--) {
    const current = indices[i] ?? 0;
    if (current < 31) {
      indices[i] = current + 1;
      return;
    }
    indices[i] = 0;
  }
}

/**
 * Generates a canonical 26-character Crockford Base32 ULID, strictly
 * monotonic within the same millisecond.
 */
export function generateUlid(nowMs: number = Date.now()): string {
  const ts = Math.max(0, Math.floor(nowMs));
  const timeChars = new Array<string>(TIME_LENGTH);
  let remaining = ts;
  for (let i = TIME_LENGTH - 1; i >= 0; i--) {
    timeChars[i] = CROCKFORD_BASE32[remaining % 32] ?? "0";
    remaining = Math.floor(remaining / 32);
  }

  if (ts === lastTimestamp) {
    incrementRandomIndices(lastRandomChars);
  } else {
    lastTimestamp = ts;
    const fresh = randomIndices();
    for (let i = 0; i < RANDOM_LENGTH; i++) {
      lastRandomChars[i] = fresh[i] ?? 0;
    }
  }

  let randomPart = "";
  for (let i = 0; i < RANDOM_LENGTH; i++) {
    randomPart += CROCKFORD_BASE32[lastRandomChars[i] ?? 0] ?? "0";
  }

  return timeChars.join("") + randomPart;
}
