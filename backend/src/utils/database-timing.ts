import type IORedis from "ioredis";
// The driver has no public way to do this: its command events don't tell which
// request a command belongs to. The integration test notices if an update of
// the driver breaks it.
import { Server } from "mongodb/lib/sdam/server.js";
import { startCall } from "./request-timing";

type MongoServer = {
  command: (
    namespace: unknown,
    command: unknown,
    options: unknown,
    callback: (error?: Error, result?: unknown) => void,
  ) => void;
};

let isTrackingMongo = false;

/**
 * Adds every command to MongoDB to the timing of its request, including the wait
 * for a free connection. Not the wait for a server while the database is down.
 *
 * There are no metrics here on purpose: MongoDB logs slow queries itself, and
 * the redis-exporter measures Redis.
 */
export function trackMongoCommands(): void {
  if (isTrackingMongo) return;
  isTrackingMongo = true;

  // oxlint-disable-next-line no-unsafe-member-access
  const server = Server.prototype as MongoServer;
  const sendCommand = server.command;

  server.command = function (namespace, command, options, callback) {
    const endCall = startCall("mongodb");

    sendCommand.call(this, namespace, command, options, (error, result) => {
      endCall();
      callback(error, result);
    });
  };
}

type RedisCommand = { promise: Promise<unknown> };
type RedisClient = {
  sendCommand: (command: RedisCommand, ...rest: unknown[]) => unknown;
};

/**
 * Adds every command of this client to the timing of its request. Not the
 * commands BullMQ waits for new jobs with, it sends those with duplicates of
 * the client.
 */
export function trackRedisCommands(client: IORedis.Redis): void {
  const redis = client as unknown as RedisClient;
  const sendCommand = redis.sendCommand.bind(client);
  // ioredis sends commands again after it lost the connection
  const measured = new WeakSet<RedisCommand>();

  redis.sendCommand = (command, ...rest) => {
    if (!measured.has(command)) {
      measured.add(command);
      const endCall = startCall("redis");
      command.promise.then(endCall, endCall);
    }

    return sendCommand(command, ...rest);
  };
}
