// statuses where retrying sends the same rejected data
const NO_RETRY_STATUSES = new Set([460, 461, 463, 464, 465, 466]);

/** the anticheat rejected the result as a bot's */
const BOT_DETECTED = 465;

const REFRESH_HINT =
  "Please refresh the page to download the new update. If the problem persists, please contact support.";

/**
 * How a failed result save is shown: whether it can be retried, the message to
 * show (the server's, rewritten where it needs explaining), and whether the
 * anticheat help questionnaire should open alongside it.
 */
export function describeSaveFailure(
  status: number,
  message: string,
): { canRetry: boolean; message: string; opensAnticheatHelp: boolean } {
  return {
    canRetry: !NO_RETRY_STATUSES.has(status),
    message: rewrite(),
    opensAnticheatHelp: status === BOT_DETECTED,
  };

  function rewrite(): string {
    if (message === "Event log required") {
      return `Event log missing. ${REFRESH_HINT}`;
    }
    if (message === "Event log invalid") {
      return "Your test's event log failed validation, so this result couldn't be saved. If this keeps happening, please contact support.";
    }
    if (message === "Old key data format") {
      return `Old key data format. ${REFRESH_HINT}`;
    }
    if (/"result\..+" is (not allowed|required)/i.test(message)) {
      return `Looks like your result data is using an incorrect schema. ${REFRESH_HINT}`;
    }
    return message;
  }
}
