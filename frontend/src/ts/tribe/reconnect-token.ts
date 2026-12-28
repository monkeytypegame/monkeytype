// The admission queue's reconnect token: the latest one the server gave this
// tab. Sent back in the handshake, it lets a player who dropped (or reloaded)
// straight back in within the server's grace window, ahead of the line. Per
// tab (sessionStorage): kept across reloads, not shared with a new tab. A
// stale one is harmless: the server puts its holder in the line.
const KEY = "tribeReconnectToken";

export function getReconnectToken(): string | undefined {
  return sessionStorage.getItem(KEY) ?? undefined;
}

export function setReconnectToken(token: string): void {
  sessionStorage.setItem(KEY, token);
}

export function clearReconnectToken(): void {
  sessionStorage.removeItem(KEY);
}
