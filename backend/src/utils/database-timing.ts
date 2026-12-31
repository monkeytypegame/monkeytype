import type IORedis from "ioredis";
// The driver has no public way to do this: its command events don't tell which
// request a command belongs to. The integration test notices if an update of
// the driver breaks it.
import { Server } from "mongodb/lib/sdam/server.js";
import { recordMongoCommand, recordRedisCommand } from "./prometheus";
import { startCall } from "./request-timing";

type MongoServer = {
  command: (
    namespace: unknown,
    command: Record<string, unknown>,
    options: unknown,
    callback: (error?: Error, result?: unknown) => void,
  ) => void;
};

let isTrackingMongo = false;

/**
 * Measures every command to MongoDB, including the wait for a free connection.
 * Not the wait for a server while the database is down.
 */
export function trackMongoCommands(): void {
  if (isTrackingMongo) return;
  isTrackingMongo = true;

  // oxlint-disable-next-line no-unsafe-member-access
  const server = Server.prototype as MongoServer;
  const sendCommand = server.command;

  server.command = function (namespace, command, options, callback) {
    const endCall = startCall("mongodb");
    const startedAt = performance.now();

    sendCommand.call(this, namespace, command, options, (error, result) => {
      endCall();
      recordMongoCommand(
        ...getMongoCommandName(command),
        performance.now() - startedAt,
      );
      callback(error, result);
    });
  };
}

/** @returns collection and name. Never use the rest, it's the query. */
function getMongoCommandName(
  command: Record<string, unknown>,
): [collection: string, name: string] {
  // { find: "users", filter: ... }, but { getMore: id, collection: "users" }
  const [name, value] = Object.entries(command)[0] ?? ["unknown"];
  const collection = name === "getMore" ? command["collection"] : value;
  return [typeof collection === "string" ? collection : "none", name];
}

type RedisCommand = {
  name: string;
  args: unknown[];
  promise: Promise<unknown>;
};
type RedisClient = {
  sendCommand: (command: RedisCommand, ...rest: unknown[]) => unknown;
};

/** These wait for something to happen, which can take forever. */
const BLOCKING_REDIS_COMMANDS = new Set([
  "blmove",
  "blpop",
  "brpop",
  "brpoplpush",
  "bzpopmax",
  "bzpopmin",
  "wait",
  "xread",
  "xreadgroup",
]);

/**
 * Measures every command of this client, also the ones BullMQ sends with it.
 * BullMQ uses duplicates of the client for its blocking commands, and those are
 * not measured.
 * @param scriptNames names of the custom commands by the sha1 of their script
 */
export function trackRedisCommands(
  client: IORedis.Redis,
  scriptNames: ReadonlyMap<string, string>,
): void {
  const redis = client as unknown as RedisClient;
  const sendCommand = redis.sendCommand.bind(client);
  // ioredis sends commands again after it lost the connection
  const measured = new WeakSet<RedisCommand>();

  redis.sendCommand = (command, ...rest) => {
    if (!BLOCKING_REDIS_COMMANDS.has(command.name) && !measured.has(command)) {
      measured.add(command);
      const endCall = startCall("redis");
      const startedAt = performance.now();

      const onDone = (): void => {
        endCall();
        recordRedisCommand(
          getRedisCommandName(command, scriptNames),
          performance.now() - startedAt,
        );
      };
      command.promise.then(onDone, onDone);
    }

    return sendCommand(command, ...rest);
  };
}

function getRedisCommandName(
  command: RedisCommand,
  scriptNames: ReadonlyMap<string, string>,
): string {
  if (command.name !== "evalsha") return command.name;
  return scriptNames.get(String(command.args[0])) ?? command.name;
}
