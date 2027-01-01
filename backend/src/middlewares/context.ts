import { getCachedConfiguration } from "../init/configuration";
import type {
  Response,
  NextFunction,
  Request as ExpressRequest,
} from "express";
import { DecodedToken } from "./auth";
import { Configuration } from "@monkeytype/schemas/configuration";
import { ExpressRequestWithContext } from "../api/types";
import { AdminLevel } from "@monkeytype/schemas/admin";

export type AdminSession = {
  accountId: string;
  name: string;
  level: AdminLevel;
};

export type Context = {
  configuration: Configuration;
  decodedToken: DecodedToken;
  /** Who is signed in to the admin panel, only set for its endpoints. */
  admin?: AdminSession;
};

/**
 * Add the context to the request
 * @param req
 * @param _res
 * @param next
 */
async function contextMiddleware(
  req: ExpressRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const configuration = await getCachedConfiguration(true);

  (req as ExpressRequestWithContext).ctx = {
    configuration,
    decodedToken: {
      type: "None",
      uid: "",
      email: "",
    },
  };

  next();
}

export default contextMiddleware;
