import { randomUUID } from "node:crypto";
import * as RedisClient from "../init/redis";
import MonkeyError, { getErrorMessage } from "./error";
import Logger from "./logger";

/** Frees the lock if the server stops before releasing it. */
const LOCK_EXPIRATION_MS = 30_000;

/**
 * Runs `callback` unless another call is still running for the same key, in
 * which case it throws a 429. Runs it without a lock if redis isn't connected.
 */
export async function withRedisLock<T>(
  key: string,
  busyMessage: string,
  callback: () => Promise<T>,
): Promise<T> {
  const connection = RedisClient.getConnection();
  if (connection === null) return callback();

  const lockKey = `monkeytype:lock:${key}`;
  const token = randomUUID();
  const acquired = await connection.set(
    lockKey,
    token,
    "PX",
    LOCK_EXPIRATION_MS,
    "NX",
  );
  if (acquired === null) throw new MonkeyError(429, busyMessage);

  try {
    return await callback();
  } finally {
    try {
      await connection.releaseLock(1, lockKey, token);
    } catch (error) {
      Logger.error(
        `Failed to release lock: ${getErrorMessage(error) ?? "Unknown error"}`,
      );
    }
  }
}
