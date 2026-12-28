import Socket from "./socket";

/** How long the server gets to answer a request. */
export const REQUEST_TIMEOUT_MS = 10_000;

/** The server didn't answer a request in time. */
export class RequestTimeoutError extends Error {
  constructor(event: string) {
    super(`Tribe request ${event} timed out`);
    this.name = "RequestTimeoutError";
  }
}

/** The connection closed (or wasn't open) before a request was answered. */
export class RequestDisconnectedError extends Error {
  constructor(event: string) {
    super(`Tribe disconnected during request ${event}`);
    this.name = "RequestDisconnectedError";
  }
}

const cancelPending = new Set<() => void>();

Socket.on("disconnect", () => {
  for (const cancel of [...cancelPending]) cancel();
});

/**
 * Emits an event and waits for the server's answer. Rejects when it takes too
 * long or the connection closes; an answer after that is ignored.
 *
 * Not socket.timeout(): its flag applies to the next emit, which the simulated
 * ping (dev) delays.
 */
export async function request<T>(event: string, payload?: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    // socket.io would keep it and send it on the next connection
    if (!Socket.connected) {
      reject(new RequestDisconnectedError(event));
      return;
    }
    const settle = (): void => {
      clearTimeout(timer);
      cancelPending.delete(cancel);
    };
    const cancel = (): void => {
      settle();
      reject(new RequestDisconnectedError(event));
    };
    const timer = setTimeout(() => {
      settle();
      reject(new RequestTimeoutError(event));
    }, REQUEST_TIMEOUT_MS);
    cancelPending.add(cancel);

    const onAnswer = (answer: T): void => {
      settle();
      // does nothing if already rejected
      resolve(answer);
    };
    if (payload === undefined) Socket.emit(event, onAnswer);
    else Socket.emit(event, payload, onAnswer);
  });
}
