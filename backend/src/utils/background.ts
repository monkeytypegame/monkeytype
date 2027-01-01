import { getErrorMessage } from "./error";
import Logger from "./logger";

/**
 * Lets work finish without the request waiting for it.
 * Logs it if it fails.
 */
export function runInBackground(name: string, work: Promise<unknown>): void {
  void logFailure(name, work);
}

async function logFailure(name: string, work: Promise<unknown>): Promise<void> {
  try {
    await work;
  } catch (e) {
    Logger.error(`${name} failed: ${getErrorMessage(e) ?? "Unknown error"}`);
  }
}
