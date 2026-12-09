import { isConfigInfinite } from "./tribe-config";
import { RoomConfig, User } from "./types";

/**
 * Finished with a result that counts - valid, saved (when logged in) and not failed.
 */
export function hasGoodResult(user: User): boolean {
  if (!user.isFinished) return false;
  const resolve = user.result?.resolve;
  if (resolve === undefined) return false;
  if ("valid" in resolve && !resolve.valid) return false;
  if ("saved" in resolve && !resolve.saved) return false;
  if ("failed" in resolve && resolve.failed) return false;
  return true;
}

/** Finished with a valid test that didn't fail (saved or not). */
export function hasPassedResult(user: User): boolean {
  if (!user.isFinished) return false;
  const resolve = user.result?.resolve;
  if (resolve === undefined) return false;
  if ("valid" in resolve && !resolve.valid) return false;
  if ("failed" in resolve && resolve.failed) return false;
  return true;
}

/**
 * The result is out of the running, so its row fades: invalid or missing, or
 * failed while someone in the race passed. When nobody passed, the failed
 * results are the standings (the longest lasting wins).
 */
export function isResultOutOfRunning(user: User, racers: User[]): boolean {
  if (!user.isFinished || hasPassedResult(user)) return false;
  const resolve = user.result?.resolve;
  if (resolve === undefined) return true;
  if ("valid" in resolve && !resolve.valid) return true;
  return racers.some(hasPassedResult);
}

/**
 * Finished without result data or with a failed test.
 */
export function hasFailedResult(user: User): boolean {
  if (!user.isFinished) return false;
  const resolve = user.result?.resolve;
  return resolve === undefined || ("failed" in resolve && resolve.failed);
}

/**
 * Progress bar width in percent.
 */
export function getProgressPercent(user: User, config: RoomConfig): number {
  const timeBased = config.mode === "time" || isConfigInfinite(config);
  if (!timeBased && hasGoodResult(user)) return 100;
  return timeBased
    ? (user.progress?.wpmProgress ?? 0)
    : (user.progress?.progress ?? 0);
}

/**
 * Text for the "other" column of the result table.
 */
export function getResultOtherText(user: User, config: RoomConfig): string {
  const result = user.result;
  if (result === undefined) return "missing result data";
  const resolve = result.resolve;
  if ("valid" in resolve && !resolve.valid) {
    return `invalid(${resolve.invalidReason})`;
  }
  if ("failed" in resolve && resolve.failed) {
    return `failed(${resolve.failedReason})`;
  }
  if ("saved" in resolve && !resolve.saved) {
    return `save failed(${resolve.saveFailedMessage})`;
  }
  if (isConfigInfinite(config)) return `${Math.round(result.testDuration)}s`;
  if ("saved" in resolve && resolve.saved && resolve.isPb) return "new pb";
  return "-";
}
