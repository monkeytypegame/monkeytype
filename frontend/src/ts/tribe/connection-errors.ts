// socket.io's disconnect reasons and connect errors, in words for players.
// Anything else (eg. a message the server sent) passes through as it is.

const OFFLINE = "You seem to be offline. Check your internet connection.";
const UNREACHABLE =
  "Couldn't reach the tribe server. It might be down or restarting, try again in a moment.";

const disconnectReasons: Record<string, string> = {
  "io server disconnect": "The tribe server closed the connection.",
  "io client disconnect": "You left tribe.",
  "ping timeout": "The tribe server stopped responding.",
  "transport close":
    "The connection to the tribe server was lost. It might be restarting, or your connection dropped.",
  "transport error": "The connection to the tribe server failed.",
  "parse error": "The tribe server sent something unexpected.",
};

// the transport couldn't connect at all
const unreachableErrors = new Set([
  "xhr poll error",
  "websocket error",
  "timeout",
]);

/** Why the connection closed, for players. */
export function describeDisconnect(
  reason: string,
  online = navigator.onLine,
): string {
  if (!online) return OFFLINE;
  return disconnectReasons[reason] ?? reason;
}

/** Why connecting failed, for players. */
export function describeConnectError(
  message: string,
  online = navigator.onLine,
): string {
  if (!online) return OFFLINE;
  if (unreachableErrors.has(message)) return UNREACHABLE;
  return message;
}
