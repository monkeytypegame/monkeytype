import * as db from "../init/db";
import { v4 as uuidv4 } from "uuid";
import Logger from "../utils/logger";
import { redact } from "../utils/redact";
import { getRequestTiming } from "../utils/request-timing";
import MonkeyError, { getErrorMessage } from "../utils/error";
import { getAuthScheme } from "./auth";
import { getKey, incrementBadAuth } from "./rate-limit";
import type { NextFunction, Response } from "express";
import { isCustomCode } from "../constants/monkey-status-codes";

import {
  recordClientErrorByVersion,
  recordServerErrorByVersion,
} from "../utils/prometheus";
import { isDevEnvironment } from "../utils/misc";
import { version } from "../version";
import { addLogWithoutPrinting } from "../dal/logs";
import { ExpressRequestWithContext } from "../api/types";

type DBError = {
  _id: string; //we are using uuid here, not objectIds
  timestamp: number;
  status: number;
  uid: string;
  message: string;
  stack?: string;
  endpoint: string;
  method: string;
  url: string;
};

type ErrorData = {
  errorId?: string;
  uid: string;
};

/** From the body parsers. `length` is the content length, if it was sent. */
function isBodyTooLargeError(
  error: Error,
): error is Error & { length?: number } {
  return "type" in error && error.type === "entity.too.large";
}

function getErrorDetails(error: Error): { message: string; stack: string } {
  let message = error.message;
  let stack = error.stack ?? "";

  if (
    error instanceof MonkeyError &&
    message === `Internal Server Error ${error.errorId}`
  ) {
    // MonkeyError hides the message of server errors from the client and moves
    // it to the first line of the stack
    const [cause, ...rest] = stack.split("\n");
    message = cause ?? message;
    stack = rest.join("\n");
  } else {
    // native stacks start by repeating the name and message
    const header = `${error.name}: ${message}`;
    if (stack.startsWith(header)) stack = stack.slice(header.length);
    if (error.name !== "Error") message = header;
    if (isBodyTooLargeError(error) && error.length !== undefined) {
      message += ` (${error.length} bytes)`;
    }
  }

  return { message: message.replace(/\s+/g, " "), stack: stack.trim() };
}

/**
 * The log pipeline parses this format, see api/alloy/config.alloy in the
 * infrastructure repo. Change both together.
 */
function formatLogLine(
  error: Error,
  req: ExpressRequestWithContext,
  res: Response,
  status: number,
  { errorId, uid }: Partial<ErrorData>,
): string {
  // values come from the client, keep them short and free of separators
  const clean = (value: string, separator = ""): string =>
    value.trim().replace(/\s+/g, separator).slice(0, 200);

  // query strings can contain sensitive data
  const path = req.originalUrl.split("?")[0] ?? "";
  const clientVersion = req.headers["x-client-version"];
  const country = req.headers["cf-ipcountry"];
  const agent = req.headers["user-agent"];

  const info = [
    `${status}`,
    req.method,
    clean(path),
    `ip=${clean(getKey(req, res))}`,
  ];
  if (uid !== undefined && uid !== "") info.push(`uid=${clean(uid)}`);
  if (typeof clientVersion === "string" && clientVersion !== "") {
    info.push(`client=${clean(clientVersion)}`);
  }
  if (typeof country === "string" && country !== "") {
    info.push(`country=${clean(country)}`);
  }
  if (agent !== undefined && agent !== "") {
    info.push(`agent=${clean(agent, "_")}`);
  }
  // the client only gets to see the id of server errors
  if (status >= 500 && errorId !== undefined) info.push(`id=${errorId}`);
  // only the kind of login, the header itself is a secret. Has to be last:
  // redactText removes long values after "Bearer " and "ApeKey "
  info.push(`auth=${getAuthScheme(req.headers.authorization)}`);

  const { message, stack } = getErrorDetails(error);
  const line = `Error: ${message}\t${info.join(" ")}${stack === "" ? "" : ` Stack: ${stack}`}`;

  // To find the slow_request line of the same request. On its own line at the
  // end, because versions of the pipeline that don't know it ignore it there.
  const timing = getRequestTiming();
  return timing !== undefined && (status >= 500 || timing.isSlow)
    ? `${line}\nrequest_id=${timing.id}`
    : line;
}

async function errorHandlingMiddleware(
  error: Error,
  req: ExpressRequestWithContext,
  res: Response,
  _next: NextFunction,
): Promise<void> {
  try {
    const monkeyError = error as MonkeyError;
    let status = 500;
    const data: { errorId?: string; uid: string } = {
      errorId: monkeyError.errorId ?? uuidv4(),
      uid: monkeyError.uid ?? req.ctx?.decodedToken?.uid,
    };
    let message = "Unknown error";

    if (/ECONNREFUSED.*27017/i.test(error.message)) {
      message = "Could not connect to the database. It may be down.";
    } else if (error instanceof URIError || error instanceof SyntaxError) {
      status = 400;
      message = "Unprocessable request";
    } else if ("type" in error && error.type === "encoding.unsupported") {
      // from the body parsers
      status = 415;
      message = "Unsupported content encoding";
    } else if (isBodyTooLargeError(error)) {
      status = 413;
      message = "Request is too large";
    } else if (error instanceof MonkeyError) {
      message = error.message;
      status = error.status;
    } else {
      message = `Oops! Our monkeys dropped their bananas. Please try again later. - ${data.errorId}`;
    }

    await incrementBadAuth(req, res, status);

    if (status >= 400 && status < 500) {
      recordClientErrorByVersion(
        req.headers["x-client-version"] as string | undefined,
      );
    }

    const line = formatLogLine(error, req, res, status, data);
    if (status < 500) {
      // the client's fault, we handled it as intended
      Logger.warning(line);
    } else {
      Logger.error(line);
    }

    if (!isDevEnvironment() && status >= 500 && status !== 503) {
      recordServerErrorByVersion(version);

      const { uid, errorId } = data as {
        uid: string;
        errorId: string;
      };

      try {
        await addLogWithoutPrinting(
          "system_error",
          `${status} ${errorId} ${error.message} ${error.stack}`,
          uid,
        );
        await db.collection<DBError>("errors").insertOne({
          _id: errorId,
          timestamp: Date.now(),
          status: status,
          uid,
          message: redact(error.message),
          stack: redact(error.stack),
          endpoint: redact(req.originalUrl),
          method: req.method,
          url: redact(req.url),
        });
      } catch (e) {
        Logger.error("Logging to db failed.");
        Logger.error(getErrorMessage(e) ?? "Unknown error");
        console.error(e);
      }
    }

    if (status < 500) {
      delete data.errorId;
    }

    handleErrorResponse(res, status, message, data);
    return;
  } catch (e) {
    Logger.error("Error handling middleware failed.");
    Logger.error(getErrorMessage(e) ?? "Unknown error");
    console.error(e);
  }

  handleErrorResponse(
    res,
    500,
    "Something went really wrong, please contact support.",
  );
}

function handleErrorResponse(
  res: Response,
  status: number,
  message: string,
  data?: ErrorData,
): void {
  res.status(status);
  if (isCustomCode(status)) {
    res.statusMessage = message;
  }

  res.json({ message, data: data ?? null });
}

export default errorHandlingMiddleware;
