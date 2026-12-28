import Socket from "../socket";
import * as TribeTypes from "../../types";
import { isDevEnvironment } from "../../../utils/env";
import { logPackets } from "../packet-log";

type VersionCheckResponse = {
  status: string;
  version: string;
};

async function versionCheck(
  expectedVersion: string,
): Promise<VersionCheckResponse> {
  return new Promise((resolve) => {
    Socket.emit(
      "system_version_check",
      { version: expectedVersion },
      (response: VersionCheckResponse) => {
        resolve(response);
      },
    );
  });
}

async function stats(): Promise<TribeTypes.SystemStats> {
  return new Promise((resolve) => {
    Socket.emit("system_stats", (response: TribeTypes.SystemStats) => {
      resolve(response);
    });
  });
}

async function time(): Promise<{ serverTime: number }> {
  return new Promise((resolve) => {
    Socket.emit("system_time", (response: { serverTime: number }) => {
      resolve(response);
    });
  });
}

function connect(callback: () => void): void {
  Socket.on("connect", () => {
    if (isDevEnvironment()) logPackets(Socket.io.engine);
    callback();
  });
}

/** The server pushes the stats while subscribed (the menu is open). */
function statsSubscribe(): void {
  Socket.emit("system_stats_subscribe");
}

function statsUnsubscribe(): void {
  Socket.emit("system_stats_unsubscribe");
}

/** Listens for pushed stats; returns the unlisten. */
function statsUpdate(
  callback: (data: Pick<TribeTypes.SystemStats, "stats">) => void,
): () => void {
  Socket.on("system_stats_update", callback);
  return () => {
    Socket.off("system_stats_update", callback);
  };
}

/**
 * The server's admission queue: sent first on every connect, then while
 * waiting on each move, and once more when let in.
 */
function queue(callback: (data: TribeTypes.SystemQueue) => void): void {
  Socket.on("system_queue", callback);
}

function disconnect(
  callback: (reason: string, details?: unknown) => void,
): void {
  Socket.on("disconnect", callback);
}

function connectFailed(callback: (err: Error) => void): void {
  Socket.on("connect_failed", callback);
}

function connectError(callback: (err: Error) => void): void {
  Socket.on("connect_error", callback);
}

function reconnect(callback: (attempt: number) => void): void {
  Socket.on("reconnect", callback);
}

function reconnectAttempt(callback: (attempt: number) => void): void {
  Socket.on("reconnect_attempt", callback);
}

function notification(
  callback: (data: {
    message: string;
    level?: number;
    playMentionSound?: boolean;
  }) => void,
): void {
  Socket.on("system_notification", callback);
}

export default {
  in: {
    connect,
    reconnect,
    reconnectAttempt,
    disconnect,
    connectFailed,
    connectError,
    notification,
    statsUpdate,
    queue,
  },
  out: {
    versionCheck,
    stats,
    statsSubscribe,
    statsUnsubscribe,
    time,
  },
};
