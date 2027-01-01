import { adminContract } from "@monkeytype/contracts/admin";
import { EndpointMetadata } from "@monkeytype/contracts/util/api";
import { hasAdminLevel } from "@monkeytype/schemas/admin";
import { createSignal } from "solid-js";

import type { GetMeResponse } from "@monkeytype/contracts/admin";

const [getMe, setMe] = createSignal<GetMeResponse["data"] | null>(null);
export { getMe, setMe };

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
