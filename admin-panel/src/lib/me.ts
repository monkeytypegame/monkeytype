import { adminContract } from "@monkeytype/contracts/admin";
import { EndpointMetadata } from "@monkeytype/contracts/util/api";
import { hasAdminLevel } from "@monkeytype/schemas/admin";
import { createSignal } from "solid-js";

import type { GetMeResponse } from "@monkeytype/contracts/admin";

import { api, load } from "./api";
import { getSession } from "./session";

const [getMe, setMe] = createSignal<GetMeResponse["data"] | null>(null);
export { getMe, setMe };

/** Who is signed in, also after their own level changed. */
export async function loadMe(): Promise<void> {
  const session = getSession();
  const me = await load(api.getMe());
  // another tab can sign somebody else in meanwhile
  if (getSession()?.token === session?.token) setMe(me);
}

export type Endpoint = keyof typeof adminContract;

/** Whether the signed in admin's level allows an endpoint, as it declares. */
export function can(endpoint: Endpoint): boolean {
  const me = getMe();
  const { requireAdminLevel }: EndpointMetadata =
    adminContract[endpoint].metadata;
  return (
    me !== null &&
    requireAdminLevel !== undefined &&
    hasAdminLevel(me.level, requireAdminLevel)
  );
}
