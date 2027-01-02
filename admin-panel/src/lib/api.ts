import { adminContract } from "@monkeytype/contracts/admin";
import { psasContract } from "@monkeytype/contracts/psas";
import { EndpointMetadata } from "@monkeytype/contracts/util/api";
import { initClient, tsRestFetchApi } from "@ts-rest/core";
import { envConfig } from "virtual:env-config";

import { getSession, endSession } from "./session";

export const api = initClient(adminContract, {
  baseUrl: envConfig.backendUrl,
  jsonQuery: true,
  api: async (request) => {
    // signing in and invites work without one, and refuse it
    const needsSession =
      (request.route.metadata as EndpointMetadata).requireAdminLevel !==
      undefined;
    const session = needsSession ? getSession() : null;
    if (session !== null) {
      request.headers["Authorization"] = `AdminSession ${session.token}`;
    }

    const response = await tsRestFetchApi(request);
    // unless somebody signed in again meanwhile
    const isCurrent = session !== null && getSession()?.token === session.token;
    if (response.status === 401 && isCurrent) endSession();
    return response;
  },
});

/** The same endpoint the site uses. */
export const psasApi = initClient(psasContract, {
  baseUrl: envConfig.backendUrl,
  jsonQuery: true,
});

type ApiResponse = { status: number; body: unknown };
type SuccessBody<T extends ApiResponse> = Extract<T, { status: 200 }>["body"];

/** @throws an error with the server's message if the request failed */
export async function unwrap<T extends ApiResponse>(
  request: Promise<T>,
): Promise<SuccessBody<T>> {
  const { status, body } = await request;
  if (status === 200) return body;

  const { message, validationErrors } = (body ?? {}) as {
    message?: string;
    validationErrors?: string[];
  };
  throw new Error(
    [message ?? `Request failed (${status})`, ...(validationErrors ?? [])].join(
      ": ",
    ),
  );
}

/** The `data` of a successful response, for queries. */
export async function load<T extends ApiResponse>(
  request: Promise<T>,
): Promise<SuccessBody<T> extends { data: infer D } ? D : never> {
  const body = (await unwrap(request)) as { data: never };
  return body.data;
}
