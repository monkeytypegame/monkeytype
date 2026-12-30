import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Response } from "express";
import type { ExpressRequestWithContext } from "../../src/api/types";
import * as db from "../../src/init/db";
import errorHandlingMiddleware from "../../src/middlewares/error";
import MonkeyError from "../../src/utils/error";
import Logger from "../../src/utils/logger";
import * as Misc from "../../src/utils/misc";

describe("error middleware", () => {
  const warningMock = vi.spyOn(Logger, "warning");
  const errorMock = vi.spyOn(Logger, "error");
  const infoMock = vi.spyOn(Logger, "info");
  const insertOneMock = vi.fn();

  const res = {
    status: vi.fn(),
    json: vi.fn(),
  } as unknown as Response;

  function request(uid = "", headers = {}): ExpressRequestWithContext {
    return {
      method: "GET",
      originalUrl: "/users/bob/profile?token=secret",
      url: "/users/bob/profile?token=secret",
      headers: { "cf-connecting-ip": "1.2.3.4", ...headers },
      ctx: { decodedToken: { uid } },
    } as unknown as ExpressRequestWithContext;
  }

  beforeEach(() => {
    [warningMock, errorMock, infoMock].forEach((it) =>
      it.mockReset().mockReturnValue(undefined as never),
    );
    insertOneMock.mockReset();
    vi.spyOn(Misc, "isDevEnvironment").mockReturnValue(false);
    vi.spyOn(db, "collection").mockReturnValue({
      insertOne: insertOneMock,
    } as never);
  });

  it("logs client errors as warnings with request info", async () => {
    await errorHandlingMiddleware(
      new MonkeyError(404, "User not found", "get user profile"),
      request("uid1", { "x-client-version": "v1 .0" }),
      res,
      vi.fn(),
    );

    expect(warningMock).toHaveBeenCalledExactlyOnceWith(
      "Error: User not found\t404 GET /users/bob/profile ip=1.2.3.4 uid=uid1 client=v1.0 Stack: get user profile",
    );
    expect(errorMock).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it("leaves out missing uid, client version and stack", async () => {
    await errorHandlingMiddleware(
      new MonkeyError(429, "Limit reached"),
      request(),
      res,
      vi.fn(),
    );

    expect(warningMock).toHaveBeenCalledExactlyOnceWith(
      "Error: Limit reached\t429 GET /users/bob/profile ip=1.2.3.4",
    );
  });

  it("logs 503 as error", async () => {
    await errorHandlingMiddleware(
      new MonkeyError(503, "Down"),
      request(),
      res,
      vi.fn(),
    );

    expect(errorMock).toHaveBeenCalledOnce();
    expect(warningMock).not.toHaveBeenCalled();
  });

  it("logs unexpected errors with their stack and stores them", async () => {
    await errorHandlingMiddleware(
      new TypeError("boom\nbang"),
      request(),
      res,
      vi.fn(),
    );

    expect(errorMock).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(
        /^Error: TypeError: boom bang\t500 GET \/users\/bob\/profile ip=1\.2\.3\.4 id=[\w-]{36} Stack: at .*\n\s+at /,
      ),
    );
    expect(infoMock).not.toHaveBeenCalled();
    // logs and errors collections
    expect(insertOneMock).toHaveBeenCalledTimes(2);
  });

  it("logs the hidden message of server errors", async () => {
    const error = new MonkeyError(500, "Real cause", "do thing", "uid1");

    await errorHandlingMiddleware(error, request(), res, vi.fn());

    expect(errorMock).toHaveBeenCalledExactlyOnceWith(
      `Error: Real cause\t500 GET /users/bob/profile ip=1.2.3.4 uid=uid1 id=${error.errorId} Stack: do thing`,
    );
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        message: `Internal Server Error ${error.errorId}`,
      }),
    );
  });

  it("still logs server errors if storing them fails", async () => {
    insertOneMock.mockRejectedValue(new Error("db down"));

    await errorHandlingMiddleware(new Error("boom"), request(), res, vi.fn());

    expect(errorMock).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/^Error: boom\t500 /),
    );
  });
});
