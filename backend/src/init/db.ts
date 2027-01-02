import {
  AuthMechanism,
  Collection,
  Db,
  MongoClient,
  type MongoClientOptions,
  type WithId,
} from "mongodb";
import MonkeyError, { getErrorMessage } from "../utils/error";
import Logger from "../utils/logger";
import { trackMongoCommands } from "../utils/database-timing";
import { isDevEnvironment } from "../utils/misc";

let db: Db;
let adminPanelDb: Db | undefined;
let mongoClient: MongoClient;
let adminPanelClient: MongoClient | undefined;

export async function connect(): Promise<void> {
  const {
    DB_USERNAME,
    DB_PASSWORD,
    DB_AUTH_MECHANISM,
    DB_AUTH_SOURCE,
    DB_URI,
    DB_NAME,
  } = process.env;

  const authProvided =
    DB_USERNAME !== undefined &&
    DB_USERNAME !== "" &&
    DB_PASSWORD !== undefined &&
    DB_PASSWORD !== "";
  const uriProvided = DB_URI !== undefined && DB_URI !== "";
  const nameProvided = DB_NAME !== undefined && DB_NAME !== "";

  if (!nameProvided || !uriProvided) {
    throw new Error("No database configuration provided");
  }

  const auth = authProvided
    ? {
        username: DB_USERNAME,
        password: DB_PASSWORD,
      }
    : undefined;

  const connectionOptions: MongoClientOptions = {
    connectTimeoutMS: 2000,
    serverSelectionTimeoutMS: 2000,
    auth: auth,
    authMechanism: DB_AUTH_MECHANISM as AuthMechanism | undefined,
    authSource: DB_AUTH_SOURCE,
  };

  trackMongoCommands();
  mongoClient = new MongoClient(
    DB_URI ?? global.__MONGO_URI__, // Set in tests only
    connectionOptions,
  );

  try {
    await mongoClient.connect();
    db = mongoClient.db(DB_NAME);
  } catch (error) {
    Logger.error(getErrorMessage(error) ?? "Unknown error");
    Logger.error(
      "Failed to connect to database. Exiting with exit status code 1.",
    );
    process.exit(1);
  }

  connectAdminPanel(`${DB_NAME}-admin-panel`);
}

/**
 * Only the admin panel needs this one, so a problem with it doesn't stop the
 * API. The driver connects with the first command, and tries again if it fails.
 */
function connectAdminPanel(name: string): void {
  const uri = process.env["ADMIN_DB_URI"];

  if (uri === undefined || uri === "") {
    if (isDevEnvironment()) {
      adminPanelDb = mongoClient.db(name);
    } else {
      // never the normal user, it shouldn't have access
      Logger.error("The admin panel doesn't work, ADMIN_DB_URI is missing");
    }
    return;
  }

  try {
    adminPanelClient = new MongoClient(uri, {
      connectTimeoutMS: 2000,
      serverSelectionTimeoutMS: 2000,
    });
    adminPanelDb = adminPanelClient.db(name);
  } catch (error) {
    Logger.error(
      `The admin panel doesn't work, ADMIN_DB_URI is wrong: ${getErrorMessage(error)}`,
    );
  }
}

export const getDb = (): Db | undefined => db;

export function collection<T>(collectionName: string): Collection<WithId<T>> {
  if (db === undefined) {
    throw new MonkeyError(500, "Database is not initialized.");
  }

  return db.collection<WithId<T>>(collectionName);
}

/**
 * For what belongs to the admin panel itself, like its accounts. It's in a
 * database of its own, next to the main one: `monkeytype-admin-panel`. In
 * production only the user in ADMIN_DB_URI can access it.
 */
export function adminPanelCollection<T>(
  collectionName: string,
): Collection<WithId<T>> {
  if (adminPanelDb === undefined) {
    throw new MonkeyError(503, "The admin panel has no database");
  }

  return adminPanelDb.collection<WithId<T>>(collectionName);
}

export async function close(): Promise<void> {
  await Promise.all([mongoClient?.close(), adminPanelClient?.close()]);
}
